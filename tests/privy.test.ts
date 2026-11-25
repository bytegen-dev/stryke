import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { after, test } from "node:test";
import { createMemoryAccountStore, createSqlAccountStore, type AccountStore } from "../src/lib/accounts/store.ts";
import { createChallenge } from "../src/lib/auth/challenge.ts";
import { completePrivyLogin, providerOf, type PrivyLoginDeps } from "../src/lib/auth/privyLogin.ts";
import { encodeBase58 } from "../src/lib/base58.ts";
import { normalizeVerificationKey, verifyPrivyToken, type PrivyClaims } from "../src/lib/privy/server.ts";
import { memoryPostgres } from "./helpers/pg.ts";

const APP = "appid123456789abcdefgh";
const SECRET = "test-secret-test-secret-test-secret-123";
const DOMAIN = "app.replay.money";
const NOW = 1_795_300_000;

/* ---- the token ---- */

const claims = (over: Partial<PrivyClaims> = {}): PrivyClaims => ({ user_id: "did:privy:abc", app_id: APP, expiration: NOW + 3600, ...over });
const verify = (token: string | null, c: PrivyClaims | Error, extra: Parameters<typeof verifyPrivyToken>[1] = {}) =>
  verifyPrivyToken(token, { configured: true, appId: APP, now: () => NOW * 1000, verify: async () => { if (c instanceof Error) throw c; return c; }, ...extra });

test("a token Privy vouches for gives the DID it carries, and nothing in the request can say who someone is", async () => {
  assert.deepEqual(await verify("tok", claims()), { ok: true, identity: { did: "did:privy:abc", expiresAt: NOW + 3600 } });
});

test("a missing, rejected, subject-less, foreign-app or expired token is a refusal, never an exception", async () => {
  assert.deepEqual(await verify(null, claims()), { ok: false, why: "no privy access token" });
  assert.deepEqual(await verify("  ", claims()), { ok: false, why: "no privy access token" });
  assert.match((await verify("tok", new Error("bad signature")) as { why: string }).why, /rejected: bad signature/);
  assert.deepEqual(await verify("tok", claims({ user_id: "" })), { ok: false, why: "privy token carries no user id" });
  assert.deepEqual(await verify("tok", claims({ user_id: 42 })), { ok: false, why: "privy token carries no user id" });
  assert.deepEqual(await verify("tok", claims({ app_id: "someone-elses-app" })), { ok: false, why: "privy token was issued for a different application" });
  assert.deepEqual(await verify("tok", claims({ expiration: NOW - 1 })), { ok: false, why: "privy token has expired" });
});

test("with Privy not configured every login is refused, whatever the token", async () => {
  const r = await verify("tok", claims(), { configured: false });
  assert.equal(r.ok, false);
  assert.match((r as { why: string }).why, /not configured/);
});

/* ---- the whole login ---- */

function wallet() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const address = encodeBase58(publicKey.export({ format: "der", type: "spki" }).subarray(-32));
  return { address, sign: (m: string) => sign(null, Buffer.from(m, "utf8"), privateKey).toString("base64") };
}

function setup(accounts: AccountStore, did = "did:privy:abc"): { deps: PrivyLoginDeps; attempt: (w: ReturnType<typeof wallet>, o?: { token?: string | null; signAs?: ReturnType<typeof wallet>; provider?: unknown }) => ReturnType<typeof completePrivyLogin> } {
  const deps: PrivyLoginDeps = {
    accounts,
    secret: SECRET,
    domain: DOMAIN,
    now: NOW,
    verifyToken: async (t) => (t === "good" ? { ok: true, identity: { did, expiresAt: NOW + 3600 } } : { ok: false, why: "privy token rejected: nope" }),
  };
  return {
    deps,
    attempt: (w, o = {}) => {
      const c = createChallenge({ address: w.address, domain: DOMAIN, secret: SECRET, now: NOW });
      return completePrivyLogin({ token: o.token === undefined ? "good" : o.token, message: c.message, signature: (o.signAs ?? w).sign(c.message), provider: o.provider }, deps);
    },
  };
}

function suite(label: string, make: () => AccountStore) {
  test(`${label}: a first Privy login makes the wallet's account, and the same login again returns it`, async () => {
    const accounts = make();
    const { attempt } = setup(accounts);
    const w = wallet();
    const first = await attempt(w, { provider: "email" });
    assert.ok(first.ok);
    assert.equal(first.ok && first.account.wallet, w.address);
    const again = await attempt(w);
    assert.ok(again.ok);
    assert.equal(again.ok && again.account.id, first.ok ? first.account.id : "");
  });

  test(`${label}: the login decides the account: signing in with another wallet gives the same account back`, async () => {
    const accounts = make();
    const { attempt } = setup(accounts, "did:privy:same-person");
    const first = await attempt(wallet());
    const second = await attempt(wallet()); // a different embedded wallet for the same login
    assert.ok(first.ok && second.ok);
    assert.equal(second.ok && second.account.id, first.ok ? first.account.id : "");
  });

  test(`${label}: a second login cannot take a wallet whose account belongs to another login`, async () => {
    const accounts = make();
    const w = wallet();
    assert.ok((await setup(accounts, "did:privy:one").attempt(w)).ok);
    const other = await setup(accounts, "did:privy:two").attempt(w);
    assert.deepEqual(other, { ok: false, status: 409, error: "That wallet already belongs to another login." });
  });

  test(`${label}: a wallet that signed in with a wallet extension first can be claimed by a login that proves it owns that wallet`, async () => {
    const accounts = make();
    const w = wallet();
    const existing = await accounts.upsertByWallet(w.address);
    const claimed = await setup(accounts, "did:privy:newcomer").attempt(w);
    assert.ok(claimed.ok);
    assert.equal(claimed.ok && claimed.account.id, existing.id);
  });

  test(`${label}: the same login arriving many times at once is one account`, async () => {
    const accounts = make();
    const w = wallet();
    const results = await Promise.all(Array.from({ length: 4 }, () => accounts.resolveOrClaimDid(w.address, { did: "did:privy:race", provider: "email" })));
    assert.ok(results.every((r) => r.ok));
    assert.equal(new Set(results.map((r) => (r.ok ? r.account.id : ""))).size, 1);
    assert.equal(results.filter((r) => r.ok && r.created).length, 1);
  });
}

suite("memory", () => createMemoryAccountStore(() => NOW));
const pg = memoryPostgres();
after(() => pg.close());
suite("postgres", () => createSqlAccountStore(pg.query));

test("a login with no good token, a signature by another wallet, a used message, or an invalid message is refused for the right reason", async () => {
  const accounts = createMemoryAccountStore(() => NOW); // the store's clock is the challenge's clock, so a used message is not taken for an expired one
  const { attempt, deps } = setup(accounts);
  const w = wallet();
  assert.deepEqual(await attempt(w, { token: "forged" }), { ok: false, status: 401, error: "privy token rejected: nope" });
  assert.deepEqual(await attempt(w, { token: null }), { ok: false, status: 401, error: "privy token rejected: nope" });
  // A verified login whose "wallet" signature is by somebody else: authentication without possession.
  assert.deepEqual(await attempt(w, { signAs: wallet() }), { ok: false, status: 401, error: "That signature doesn't match the wallet." });
  // A message used twice.
  const c = createChallenge({ address: w.address, domain: DOMAIN, secret: SECRET, now: NOW });
  const input = { token: "good", message: c.message, signature: w.sign(c.message) };
  assert.ok((await completePrivyLogin(input, deps)).ok);
  assert.deepEqual(await completePrivyLogin(input, deps), { ok: false, status: 400, error: "That sign-in was already used. Try again." });
  // A message that is not this server's, and a request missing its parts.
  assert.deepEqual(await completePrivyLogin({ token: "good", message: "sign this for free tokens", signature: "x" }, deps), { ok: false, status: 400, error: "That sign-in message isn't valid. Try again." });
  assert.deepEqual(await completePrivyLogin({ token: "good", message: undefined, signature: undefined }, deps), { ok: false, status: 400, error: "Send the message and the signature." });
});

test("a bad signature does not use up the message, so a good one can still follow", async () => {
  const accounts = createMemoryAccountStore(() => NOW);
  const { deps } = setup(accounts);
  const w = wallet();
  const c = createChallenge({ address: w.address, domain: DOMAIN, secret: SECRET, now: NOW });
  assert.equal((await completePrivyLogin({ token: "good", message: c.message, signature: wallet().sign(c.message) }, deps)).ok, false);
  assert.equal((await completePrivyLogin({ token: "good", message: c.message, signature: w.sign(c.message) }, deps)).ok, true);
});

test("the way someone logged in is kept as display only: unknown values become wallet", () => {
  assert.equal(providerOf("email"), "email");
  assert.equal(providerOf("google_oauth"), "google");
  assert.equal(providerOf("GOOGLE"), "google");
  assert.equal(providerOf("twitter"), "twitter");
  assert.equal(providerOf("x"), "twitter");
  assert.equal(providerOf("something else"), "wallet");
  assert.equal(providerOf(undefined), "wallet");
});

test("the verification key is accepted bare, on one line, or as pasted, and empty means not set", () => {
  const body = "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEexample";
  const pem = `-----BEGIN PUBLIC KEY-----\n${body}\n-----END PUBLIC KEY-----`;
  assert.equal(normalizeVerificationKey(body), pem);
  assert.equal(normalizeVerificationKey(`"${body}"`), pem);
  assert.equal(normalizeVerificationKey(pem), pem);
  assert.equal(normalizeVerificationKey(pem.replaceAll("\n", "\\n")), pem);
  assert.equal(normalizeVerificationKey("  "), undefined);
  assert.equal(normalizeVerificationKey(undefined), undefined);
});

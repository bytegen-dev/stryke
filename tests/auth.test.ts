import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { test } from "node:test";
import { checkChallenge, createChallenge } from "../src/lib/auth/challenge.ts";
import { createSession, readSession } from "../src/lib/auth/session.ts";
import { verifyWalletSignature } from "../src/lib/auth/verify.ts";
import { decodeBase58, encodeBase58, isSolanaAddress } from "../src/lib/base58.ts";

const SECRET = "test-secret-test-secret-test-secret-123";
const DOMAIN = "app.replay.money";
const NOW = 1_795_300_000;

/** A fresh ed25519 wallet: its address (the public key in base58) and a function that signs a message the way a wallet does. */
function wallet() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const raw = publicKey.export({ format: "der", type: "spki" }).subarray(-32);
  return { address: encodeBase58(raw), signBase64: (m: string) => sign(null, Buffer.from(m, "utf8"), privateKey).toString("base64") };
}

test("base58 round-trips, keeps leading zero bytes as 1s, and refuses characters outside the alphabet", () => {
  const cases = [new Uint8Array([0, 0, 1, 2, 3]), new Uint8Array([255, 254, 253]), new Uint8Array(32).fill(7), new Uint8Array([0])];
  for (const c of cases) assert.deepEqual(decodeBase58(encodeBase58(c)), c);
  assert.equal(encodeBase58(new Uint8Array([0, 0, 1])), "112");
  assert.equal(decodeBase58("0OIl"), null);
  assert.ok(isSolanaAddress("GKaWJkSUgraALkF5GaCNpomH9ed3Vz6xnKR62WFkpump"));
  assert.ok(isSolanaAddress("11111111111111111111111111111111"));
  assert.equal(isSolanaAddress("z".repeat(44)), false);
  assert.equal(isSolanaAddress("short"), false);
});

test("a wallet's signature checks out against its address, and nothing else's does", () => {
  const w = wallet();
  const other = wallet();
  const sig = w.signBase64("hello");
  assert.equal(verifyWalletSignature(w.address, "hello", sig), true);
  assert.equal(verifyWalletSignature(w.address, "hello!", sig), false); // another message
  assert.equal(verifyWalletSignature(other.address, "hello", sig), false); // another wallet
  assert.equal(verifyWalletSignature(w.address, "hello", "not a signature"), false);
  assert.equal(verifyWalletSignature("nonsense", "hello", sig), false);
  assert.equal(verifyWalletSignature(w.address, "hello", Buffer.alloc(64).toString("base64")), false);
});

test("a challenge names the site, the wallet and a nonce, and checks back as one this server issued", () => {
  const w = wallet();
  const c = createChallenge({ address: w.address, domain: DOMAIN, secret: SECRET, now: NOW });
  assert.match(c.message, new RegExp(`^Sign in to ${DOMAIN.replace(/\./g, "\\.")}\\n${w.address}\\n`));
  assert.ok(!c.message.includes("wants you to sign in"), "must not open like a Sign-In With Solana message, or Phantom checks it against that standard");
  assert.match(c.message, /sends no transaction and costs nothing/);
  assert.equal(c.expiresAt, NOW + 300);
  const checked = checkChallenge(c.message, { domain: DOMAIN, secret: SECRET, now: NOW + 10 });
  assert.deepEqual(checked, { ok: true, address: w.address, nonce: c.nonce, expiresAt: c.expiresAt });
});

test("a challenge is refused when it is for another site, expired, altered, made with another secret, or not a challenge at all", () => {
  const w = wallet();
  const c = createChallenge({ address: w.address, domain: DOMAIN, secret: SECRET, now: NOW });
  const ctx = { domain: DOMAIN, secret: SECRET, now: NOW + 10 };
  assert.deepEqual(checkChallenge(c.message, { ...ctx, domain: "evil.example" }), { ok: false, reason: "wrong-domain" });
  assert.deepEqual(checkChallenge(c.message, { ...ctx, now: NOW + 301 }), { ok: false, reason: "expired" });
  assert.deepEqual(checkChallenge(c.message, { ...ctx, secret: "another-secret-another-secret-another-1" }), { ok: false, reason: "not-ours" });
  // The wallet or the expiry swapped for another's: the nonce's tag no longer fits.
  const other = wallet();
  assert.deepEqual(checkChallenge(c.message.replace(w.address, other.address), ctx), { ok: false, reason: "not-ours" });
  const later = new Date((c.expiresAt + 86400) * 1000).toISOString();
  assert.deepEqual(checkChallenge(c.message.replace(/Expires At: \S+$/, `Expires At: ${later}`), ctx), { ok: false, reason: "not-ours" });
  assert.deepEqual(checkChallenge("sign this to get free tokens", ctx), { ok: false, reason: "malformed" });
});

test("a session cookie holds the account and an end date, and is refused when altered, forged, expired or made with another secret", () => {
  const { token, expiresAt } = createSession("acct_1", SECRET, NOW, 1000);
  assert.deepEqual(readSession(token, SECRET, NOW + 500), { accountId: "acct_1", expiresAt });
  assert.equal(readSession(token, SECRET, NOW + 1001), null);
  assert.equal(readSession(token, "another-secret-another-secret-another-1", NOW), null);
  const [payload, mac] = token.split(".");
  const forged = Buffer.from(JSON.stringify({ a: "acct_2", e: NOW + 999999 })).toString("base64url");
  assert.equal(readSession(`${forged}.${mac}`, SECRET, NOW), null);
  assert.equal(readSession(`${payload}.${mac}x`, SECRET, NOW), null);
  assert.equal(readSession(`${payload}.${mac}.more`, SECRET, NOW), null);
  assert.equal(readSession("", SECRET, NOW), null);
  assert.equal(readSession(undefined, SECRET, NOW), null);
  assert.equal(readSession("garbage", SECRET, NOW), null);
});

test("the whole sign-in: challenge, signed by the wallet, checked, and the signature of another wallet does not pass", () => {
  const w = wallet();
  const imposter = wallet();
  const c = createChallenge({ address: w.address, domain: DOMAIN, secret: SECRET, now: NOW });
  const checked = checkChallenge(c.message, { domain: DOMAIN, secret: SECRET, now: NOW + 5 });
  assert.ok(checked.ok);
  assert.equal(verifyWalletSignature(checked.address, c.message, w.signBase64(c.message)), true);
  assert.equal(verifyWalletSignature(checked.address, c.message, imposter.signBase64(c.message)), false);
});

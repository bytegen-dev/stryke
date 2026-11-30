import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { test } from "node:test";
import { createMemoryAccountStore } from "../src/lib/accounts/store.ts";
import { checkChallenge, createChallenge, type Purpose } from "../src/lib/auth/challenge.ts";
import { encodeBase58 } from "../src/lib/base58.ts";
import { proveWallet } from "../src/lib/watch/proof.ts";

const SECRET = "test-secret-test-secret-test-secret-123";
const DOMAIN = "app.replay.money";
const NOW = 1_795_300_000;

function wallet() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const address = encodeBase58(publicKey.export({ format: "der", type: "spki" }).subarray(-32));
  return { address, sign: (m: string) => sign(null, Buffer.from(m, "utf8"), privateKey).toString("base64") };
}
const issue = (address: string, purpose: Purpose) => createChallenge({ address, domain: DOMAIN, secret: SECRET, now: NOW, purpose }).message;
const deps = () => ({ accounts: createMemoryAccountStore(() => NOW), secret: SECRET, domain: DOMAIN, now: NOW });

test("a wallet that signs a watch message proves it, and the proof names the wallet that signed", async () => {
  const w = wallet();
  const m = issue(w.address, "watch");
  assert.deepEqual(await proveWallet({ message: m, signature: w.sign(m) }, deps()), { ok: true, wallet: w.address });
});

test("a signature by another wallet, a used message, or a missing part is refused", async () => {
  const d = deps();
  const w = wallet();
  const m = issue(w.address, "watch");
  assert.deepEqual(await proveWallet({ message: m, signature: wallet().sign(m) }, d), { ok: false, status: 401, error: "That signature doesn't match the wallet." });
  assert.equal((await proveWallet({ message: m, signature: w.sign(m) }, d)).ok, true);
  assert.deepEqual(await proveWallet({ message: m, signature: w.sign(m) }, d), { ok: false, status: 400, error: "That was already used. Try again." });
  assert.equal((await proveWallet({ message: m }, d)).ok, false);
  assert.equal((await proveWallet({}, d)).ok, false);
});

test("a sign-in message is no proof for watching, and a watch message does not sign anyone in", async () => {
  const w = wallet();
  const signin = issue(w.address, "signin");
  const watch = issue(w.address, "watch");
  assert.equal((await proveWallet({ message: signin, signature: w.sign(signin) }, deps())).ok, false);
  assert.equal(checkChallenge(watch, { domain: DOMAIN, secret: SECRET, now: NOW }).ok, false);
  assert.equal(checkChallenge(signin, { domain: DOMAIN, secret: SECRET, now: NOW, purpose: "watch" }).ok, false);
  assert.equal(checkChallenge(signin, { domain: DOMAIN, secret: SECRET, now: NOW }).ok, true);
  assert.equal(checkChallenge(watch, { domain: DOMAIN, secret: SECRET, now: NOW, purpose: "watch" }).ok, true);
});

test("a watch message from another site or that has expired is refused", async () => {
  const w = wallet();
  const other = createChallenge({ address: w.address, domain: "evil.example", secret: SECRET, now: NOW, purpose: "watch" }).message;
  assert.equal((await proveWallet({ message: other, signature: w.sign(other) }, deps())).ok, false);
  const m = issue(w.address, "watch");
  assert.deepEqual(await proveWallet({ message: m, signature: w.sign(m) }, { ...deps(), now: NOW + 3600 }), { ok: false, status: 400, error: "That took too long. Try again." });
});

test("a claim message proves the wallet for a claim and for nothing else, and no other message proves it for a claim", async () => {
  const w = wallet();
  const claim = issue(w.address, "claim");
  assert.deepEqual(await proveWallet({ message: claim, signature: w.sign(claim) }, deps(), "claim"), { ok: true, wallet: w.address });
  // The same message is no proof for watching, no sign-in, and a watch or sign-in message is no claim.
  assert.equal((await proveWallet({ message: issue(w.address, "claim"), signature: w.sign(claim) }, deps())).ok, false);
  assert.equal(checkChallenge(claim, { domain: DOMAIN, secret: SECRET, now: NOW }).ok, false);
  for (const other of ["signin", "watch"] as const) {
    const m = issue(w.address, other);
    assert.equal((await proveWallet({ message: m, signature: w.sign(m) }, deps(), "claim")).ok, false, other);
  }
  // It works once.
  const d = deps();
  assert.equal((await proveWallet({ message: claim, signature: w.sign(claim) }, d, "claim")).ok, true);
  assert.equal((await proveWallet({ message: claim, signature: w.sign(claim) }, d, "claim")).ok, false);
});

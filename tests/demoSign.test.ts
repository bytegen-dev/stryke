import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { test } from "node:test";
import { verifyWalletSignature } from "../src/lib/auth/verify.ts";
import { encodeBase58 } from "../src/lib/base58.ts";
import { demoOrderMessage, describeAction } from "../src/lib/perps/demoSign.ts";
import type { PerpAction } from "../src/lib/perps/signed.ts";

const keys = generateKeyPairSync("ed25519");
const raw = keys.publicKey.export({ format: "der", type: "spki" }).subarray(-32);
const wallet = encodeBase58(new Uint8Array(raw));
const sig = (m: string) => sign(null, Buffer.from(m), keys.privateKey).toString("base64");

const open: PerpAction = { action: "open", market: "SOL", side: "long", margin: 100, leverage: 5 };

test("a signed demo order verifies for the order it names", () => {
  const m = demoOrderMessage(open, "n1", 1000);
  assert.equal(verifyWalletSignature(wallet, m, sig(m)), true);
});

test("the same signature does not verify for a different order, nonce or time", () => {
  const m = demoOrderMessage(open, "n1", 1000);
  const s = sig(m);
  assert.equal(verifyWalletSignature(wallet, demoOrderMessage({ ...open, margin: 5000 }, "n1", 1000), s), false);
  assert.equal(verifyWalletSignature(wallet, demoOrderMessage(open, "n2", 1000), s), false);
  assert.equal(verifyWalletSignature(wallet, demoOrderMessage(open, "n1", 1001), s), false);
});

test("the prompt says the order in words", () => {
  assert.match(describeAction(open), /Open a long on SOL/);
  assert.match(demoOrderMessage({ action: "reset" }, "n", 1), /Reset the demo account/);
});

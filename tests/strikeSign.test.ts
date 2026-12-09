import assert from "node:assert/strict";
import { createHash, createPublicKey, verify } from "node:crypto";
import test from "node:test";
import { generateApiWallet, publicKeyHex, signRequest } from "../src/lib/strike/sign.ts";

test("an API wallet's public key follows from its seed", () => {
  const w = generateApiWallet();
  assert.match(w.privateKey, /^[0-9a-f]{64}$/);
  assert.match(w.publicKey, /^[0-9a-f]{64}$/);
  assert.equal(publicKeyHex(w.privateKey), w.publicKey);
});

test("a request is signed over method, path, time, nonce and body hash, and the signature verifies", () => {
  const w = generateApiWallet();
  const body = JSON.stringify({ symbol: "BTC-USD", side: "buy", type: "market", size: "0.1" });
  const h = signRequest(w.privateKey, "post", "/v2/order", body, 1704067200, "550e8400-e29b-41d4-a716-446655440000");
  assert.equal(h["X-API-Wallet-Public-Key"], w.publicKey);
  assert.equal(h["X-API-Wallet-Timestamp"], "1704067200");
  const message = `POST:/v2/order:1704067200:550e8400-e29b-41d4-a716-446655440000:${createHash("sha256").update(body).digest("hex")}`;
  const spki = Buffer.concat([Buffer.from("302a300506032b6570032100", "hex"), Buffer.from(w.publicKey, "hex")]);
  assert.equal(verify(null, Buffer.from(message), createPublicKey({ key: spki, format: "der", type: "spki" }), Buffer.from(h["X-API-Wallet-Signature"], "hex")), true);
});

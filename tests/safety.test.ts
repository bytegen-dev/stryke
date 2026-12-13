import { test } from "node:test";
import assert from "node:assert/strict";
import { assessEvm, assessMint } from "../src/lib/safety/safety.ts";

const mint = (info: Record<string, unknown>) => ({ data: { parsed: { type: "mint", info } } });
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

test("a coin that can be frozen or taken is dangerous", () => {
  assert.equal(assessMint("x", mint({ freezeAuthority: "a" })).level, "danger");
  assert.equal(assessMint("x", mint({ extensions: [{ extension: "permanentDelegate", state: { delegate: "a" } }] })).level, "danger");
  assert.equal(assessMint("x", mint({ extensions: [{ extension: "defaultAccountState", state: { accountState: "frozen" } }] })).level, "danger");
});

test("a mint authority or a small fee is a caution, a huge fee is danger", () => {
  const fee = (bps: number) => mint({ extensions: [{ extension: "transferFeeConfig", state: { newerTransferFee: { transferFeeBasisPoints: bps } } }] });
  assert.equal(assessMint("x", mint({ mintAuthority: "a" })).level, "caution");
  assert.equal(assessMint("x", fee(100)).level, "caution");
  assert.equal(assessMint("x", fee(9000)).level, "danger");
});

test("a plain coin has no red flags, and what cannot be read is unknown", () => {
  assert.equal(assessMint("x", mint({ freezeAuthority: null, mintAuthority: null })).level, "none");
  assert.equal(assessMint("x", null).level, "unknown");
  assert.equal(assessEvm(undefined).level, "unknown");
});

test("a known issuer's powers are a caution", () => {
  assert.equal(assessMint(USDC, mint({ freezeAuthority: "a", mintAuthority: "b" })).level, "caution");
});

test("an EVM honeypot is dangerous, and taxes read as percent", () => {
  assert.equal(assessEvm({ is_honeypot: "1" }).level, "danger");
  assert.deepEqual(assessEvm({ is_honeypot: "0", sell_tax: "0.05", is_open_source: "1" }), { level: "caution", reasons: [{ code: "sellTax", percent: 5 }] });
  assert.equal(assessEvm({ is_honeypot: "0", sell_tax: "0.99" }).level, "danger");
});

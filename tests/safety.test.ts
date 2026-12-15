import { test } from "node:test";
import assert from "node:assert/strict";
import { assessEvm, assessMint, checklist, UNKNOWN } from "../src/lib/safety/safety.ts";

const mint = (info: Record<string, unknown>) => ({ data: { parsed: { type: "mint", info } } });
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

test("a coin that can be frozen or taken is dangerous", () => {
  assert.equal(assessMint("x", mint({ freezeAuthority: "a" })).level, "danger");
  assert.equal(assessMint("x", mint({ extensions: [{ extension: "permanentDelegate", state: { delegate: "a" } }] })).level, "danger");
  assert.equal(assessMint("x", mint({ extensions: [{ extension: "defaultAccountState", state: { accountState: "frozen" } }] })).level, "danger");
});

test("a mint authority or a high fee is a caution, a huge fee is danger, a small one passes", () => {
  const fee = (bps: number) => mint({ extensions: [{ extension: "transferFeeConfig", state: { newerTransferFee: { transferFeeBasisPoints: bps } } }] });
  assert.equal(assessMint("x", mint({ mintAuthority: "a" })).level, "caution");
  assert.equal(assessMint("x", fee(100)).level, "none");
  assert.equal(assessMint("x", fee(300)).level, "none");
  assert.equal(assessMint("x", fee(400)).level, "caution");
  const small = checklist(assessMint("x", fee(100)), "solana").find((r) => r.check === "fee");
  assert.deepEqual(small, { check: "fee", found: [], percent: 1 });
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

test("the checklist passes what was not found and fails what was", () => {
  const rows = checklist({ level: "danger", reasons: [{ code: "frozenDefault" }] }, "solana");
  assert.deepEqual(rows.filter((r) => r.found.length).map((r) => r.check), ["freeze"]);
  assert.equal(rows.length, 5);
  assert.equal(checklist({ level: "none", reasons: [] }, "base").every((r) => r.found.length === 0), true);
});

test("a coin that was not read, or whose code is hidden, gets no passes", () => {
  assert.deepEqual(checklist(UNKNOWN, "solana"), []);
  assert.deepEqual(checklist({ level: "caution", reasons: [{ code: "closedSource" }] }, "base").map((r) => r.check), ["code"]);
});

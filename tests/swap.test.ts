import assert from "node:assert/strict";
import { test } from "node:test";
import { fromRaw, readQuote, toRaw } from "../src/lib/wallet/swap.ts";

const MINT = "CoinMint11111111111111111111111111111111111";

test("a typed amount becomes the token's smallest unit, and anything that cannot be one is refused", () => {
  assert.equal(toRaw(0.01, 9), "10000000");
  assert.equal(toRaw(1.5, 6), "1500000");
  assert.equal(toRaw(0.1 + 0.2, 9), "300000000"); // no 0.30000000000000004 slip
  for (const bad of [0, -1, NaN, Infinity, 1e-12]) assert.equal(toRaw(bad, 9), null, String(bad));
  assert.equal(toRaw(1, -1), null);
  assert.equal(toRaw(1, 19), null);
  assert.equal(toRaw(1e12, 9), null); // past what a number holds exactly
  assert.equal(fromRaw("707918", 6), 0.707918);
});

const jup = { inAmount: "10000000", outAmount: "707918", otherAmountThreshold: "700839", priceImpactPct: "0.012", routePlan: [{ swapInfo: { label: "Scorch" } }, { swapInfo: { label: "Deriverse" } }, { swapInfo: { label: "Scorch" } }] };

test("Jupiter's answer becomes what a person is shown: what goes in, what comes out, the least they get and the price impact", () => {
  const q = readQuote("buy", MINT, 6, 100, jup);
  assert.deepEqual([q.side, q.mint, q.inAmount, q.outAmount, q.minOutAmount, q.slippageBps], ["buy", MINT, 0.01, 0.707918, 0.700839, 100]);
  assert.equal(q.priceImpactPct, 1.2); // Jupiter gives a fraction: 0.012 is 1.2 percent
  assert.deepEqual(q.route, ["Scorch", "Deriverse"]);
  const sell = readQuote("sell", MINT, 6, 50, { ...jup, inAmount: "5000000", outAmount: "20000000", otherAmountThreshold: "19900000" });
  assert.deepEqual([sell.inAmount, sell.outAmount, sell.minOutAmount], [5, 0.02, 0.0199]); // a sell's out side is SOL: nine decimals
});

test("an answer with no route, no amount out or odd numbers is not shown to approve", () => {
  assert.throws(() => readQuote("buy", MINT, 6, 100, {}), /no route/);
  assert.throws(() => readQuote("buy", MINT, 6, 100, { ...jup, routePlan: [] }), /no route/);
  assert.throws(() => readQuote("sell", MINT, 6, 100, { ...jup, outAmount: "0" }), /too small/);
  assert.equal(readQuote("buy", MINT, 6, 100, { ...jup, priceImpactPct: "nope" }).priceImpactPct, 0);
});

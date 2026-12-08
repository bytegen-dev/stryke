import assert from "node:assert/strict";
import { test } from "node:test";
import { applyBuy, cdf, openPool, priceYes, quoteBuy, quoteSell } from "../src/lib/predict/pmamm.ts";

const near = (a: number, b: number, eps: number) => assert.ok(Math.abs(a - b) < eps, `${a} is not within ${eps} of ${b}`);

test("the normal cumulative is right at a few points", () => {
  near(cdf(0), 0.5, 1e-6);
  near(cdf(1), 0.841345, 1e-4);
  near(cdf(-1.96), 0.025, 1e-3);
});

test("a pool opened at a chance quotes that chance", () => {
  for (const c of [0.1, 0.35, 0.5, 0.8]) near(priceYes(openPool(1000, c)), c, 1e-3);
});

test("buying YES raises the chance and costs less than a dollar a share", () => {
  const q = quoteBuy(openPool(1000, 0.5), "yes", 100);
  assert.ok(q.after > 0.5);
  assert.ok(q.avgPrice < 1 && q.avgPrice > 0.5);
  assert.ok(q.shares > 100);
});

test("buying NO lowers the chance, and a bigger buy moves it more", () => {
  const pool = openPool(1000, 0.5);
  const small = quoteBuy(pool, "no", 20);
  const big = quoteBuy(pool, "no", 200);
  assert.ok(small.after < 0.5);
  assert.ok(big.impact > small.impact);
});

test("a deeper pool moves less for the same buy", () => {
  assert.ok(quoteBuy(openPool(5000, 0.5), "yes", 100).impact < quoteBuy(openPool(500, 0.5), "yes", 100).impact);
});

test("applying a buy leaves the pool on the quoted chance", () => {
  const pool = openPool(1000, 0.4);
  near(priceYes(applyBuy(pool, "yes", 150)), quoteBuy(pool, "yes", 150).after, 1e-6);
});

test("selling what was just bought returns a little less than was paid", () => {
  const pool = openPool(1000, 0.5);
  const buy = quoteBuy(pool, "yes", 100);
  const back = quoteSell(applyBuy(pool, "yes", 100), "yes", buy.shares);
  assert.ok(back.proceeds <= 100 + 1e-6);
  assert.ok(back.proceeds > 99);
  near(back.after, 0.5, 1e-3);
});

test("selling YES lowers the chance and selling NO raises it", () => {
  const pool = openPool(1000, 0.5);
  assert.ok(quoteSell(pool, "yes", 50).after < 0.5);
  assert.ok(quoteSell(pool, "no", 50).after > 0.5);
});

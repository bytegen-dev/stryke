import assert from "node:assert/strict";
import { test } from "node:test";
import type { Receive, Trade } from "../src/lib/chain/types.ts";
import { openPositions } from "../src/lib/watch/positions.ts";

const A = "CoinA1111111111111111111111111111111111111";
const B = "CoinB1111111111111111111111111111111111111";
const buy = (mint: string, tokens: number, amount: number, time: number, signature = `b${time}`): Trade => ({ side: "buy", mint, tokens, amount, time, signature });
const sell = (mint: string, tokens: number, amount: number, time: number, signature = `s${time}`): Trade => ({ side: "sell", mint, tokens, amount, time, signature });
const close = (a: number, b: number) => assert.ok(Math.abs(a - b) < 1e-9, `${a} is not ${b}`);

test("a bought coin is an open position with its cost and when it was opened", () => {
  const { positions } = openPositions([buy(A, 1000, 2, 100)], []);
  assert.equal(positions.length, 1);
  assert.equal(positions[0].mint, A);
  assert.equal(positions[0].tokens, 1000);
  assert.equal(positions[0].cost, 2);
  assert.equal(positions[0].openedAt, 100);
  assert.equal(positions[0].free, false);
});

test("a sell uses up the oldest tokens first, so what is left keeps the cost of the newest", () => {
  // 1000 tokens for 1 SOL, then 1000 for 3 SOL; selling 1500 uses all of the first and half of the second.
  const { positions, realized } = openPositions([buy(A, 1000, 1, 100), buy(A, 1000, 3, 200), sell(A, 1500, 5, 300)], []);
  assert.equal(positions[0].tokens, 500);
  close(positions[0].cost, 1.5);
  assert.equal(positions[0].openedAt, 200); // the oldest tokens still held came in at 200
  assert.equal(realized.length, 1);
  close(realized[0].cost, 2.5); // 1 + half of 3
  close(realized[0].proceeds, 5);
});

test("a coin sold out is no longer a position, and bought again later it starts fresh", () => {
  const closed = openPositions([buy(A, 100, 1, 100), sell(A, 100, 2, 200)], []);
  assert.equal(closed.positions.length, 0);
  const again = openPositions([buy(A, 100, 1, 100), sell(A, 100, 2, 200), buy(A, 50, 0.5, 300)], []);
  assert.equal(again.positions.length, 1);
  assert.equal(again.positions[0].tokens, 50);
  assert.equal(again.positions[0].openedAt, 300);
});

test("tokens that were received for nothing are held at a cost of zero, and the position says it is free", () => {
  const receives: Receive[] = [{ mint: B, tokens: 5000, time: 150, signature: "r1" }];
  const { positions } = openPositions([], receives);
  assert.equal(positions[0].cost, 0);
  assert.equal(positions[0].free, true);
  // Bought on top of a gift, the position is no longer all free, and the gift is used up first.
  const mixed = openPositions([buy(B, 1000, 1, 200)], receives);
  assert.equal(mixed.positions[0].free, false);
  close(mixed.positions[0].cost, 1);
  const afterSell = openPositions([buy(B, 1000, 1, 200), sell(B, 5000, 2, 300)], receives);
  close(afterSell.positions[0].cost, 1); // the free tokens went first, the bought ones are all that is left
  close(afterSell.realized[0].cost, 0);
});

test("a sell of tokens with no known source costs nothing and does not break anything", () => {
  const { positions, realized } = openPositions([sell(A, 100, 1, 100)], []);
  assert.equal(positions.length, 0);
  assert.equal(realized[0].cost, 0);
  close(realized[0].proceeds, 1);
});

test("in the same second a buy is applied before a sell, and positions come largest cost first", () => {
  const { positions } = openPositions([sell(A, 100, 1, 100), buy(A, 100, 0.5, 100), buy(B, 10, 3, 120)], []);
  assert.deepEqual(positions.map((p) => p.mint), [B]); // A bought and sold in the same second: nothing left
  const two = openPositions([buy(A, 10, 1, 1), buy(B, 10, 3, 2)], []);
  assert.deepEqual(two.positions.map((p) => p.mint), [B, A]);
});

test("a buy whose amount is not a number is held as free tokens, never with a NaN cost", () => {
  const { positions, realized } = openPositions([buy(A, 1000, Number.NaN, 100), buy(B, 10, 1, 100), sell(B, 10, Number.NaN, 200)], []);
  assert.equal(positions.length, 1);
  assert.equal(positions[0].cost, 0);
  assert.equal(positions[0].free, true);
  assert.ok(realized.every((r) => Number.isFinite(r.proceeds) && Number.isFinite(r.cost)));
});

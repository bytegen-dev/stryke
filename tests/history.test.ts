import assert from "node:assert/strict";
import { test } from "node:test";
import type { Receive, Trade } from "../src/lib/chain/types.ts";
import { closedTrades, tradeHistory } from "../src/lib/watch/history.ts";

const A = "CoinA1111111111111111111111111111111111111";
const buy = (tokens: number, amount: number, time: number): Trade => ({ side: "buy", mint: A, tokens, amount, time, signature: `b${time}` });
const sell = (tokens: number, amount: number, time: number): Trade => ({ side: "sell", mint: A, tokens, amount, time, signature: `s${time}` });

test("history lists newest first and gives each sell what it made over its cost", () => {
  const rows = tradeHistory([buy(1000, 2, 100), sell(500, 3, 200)], []);
  assert.deepEqual(rows.map((r) => r.kind), ["sell", "buy"]);
  assert.ok(Math.abs((rows[0].result ?? NaN) - 2) < 1e-9); // 3 received, 1 spent on the half that was sold
  assert.equal(rows[1].result, undefined);
});

test("tokens received for nothing are listed as received, at no cost", () => {
  const got: Receive = { mint: A, tokens: 10, time: 50, signature: "r50" };
  const rows = tradeHistory([], [got]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].kind, "received");
  assert.equal(rows[0].amount, 0);
});

test("history is cut to the newest rows", () => {
  const trades = Array.from({ length: 5 }, (_, i) => buy(1, 1, i + 1));
  const rows = tradeHistory(trades, [], 3);
  assert.deepEqual(rows.map((r) => r.time), [5, 4, 3]);
});

test("a trade runs from the buy that opens a position to the sell that closes it, however many buys and sells are between", () => {
  const closed = closedTrades([buy(1000, 2, 100), buy(1000, 3, 200), sell(500, 1, 300), sell(1500, 6, 400)], []);
  assert.equal(closed.length, 1);
  const t = closed[0];
  assert.deepEqual([t.invested, t.received, t.result, t.openedAt, t.closedAt, t.buys, t.sells], [5, 7, 2, 100, 400, 2, 2]);
  assert.ok(Math.abs((t.pct ?? NaN) - 40) < 1e-9);
});

test("a position still open is not a finished trade, and a coin bought again later is a second trade", () => {
  assert.deepEqual(closedTrades([buy(1000, 2, 100), sell(400, 1, 200)], []), []);
  const two = closedTrades([buy(1000, 2, 100), sell(1000, 1, 200), buy(10, 1, 300), sell(10, 4, 400)], []);
  assert.deepEqual(two.map((t) => [t.openedAt, t.closedAt, t.result]), [[300, 400, 3], [100, 200, -1]]); // newest first
});

test("tokens that arrived free have no cost to measure a gain from, and a sell with no purchase on record is left out", () => {
  const free: Receive = { mint: A, tokens: 100, time: 50, signature: "r1" };
  const [t] = closedTrades([sell(100, 3, 60)], [free]);
  assert.deepEqual([t.invested, t.received, t.pct], [0, 3, null]);
  assert.deepEqual(closedTrades([sell(100, 3, 60)], []), []);
});

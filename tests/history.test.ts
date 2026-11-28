import assert from "node:assert/strict";
import { test } from "node:test";
import type { Receive, Trade } from "../src/lib/chain/types.ts";
import { tradeHistory } from "../src/lib/watch/history.ts";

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

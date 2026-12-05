import assert from "node:assert/strict";
import test from "node:test";
import { winRateOf } from "../src/lib/perps/paper.ts";

test("the win rate counts finished trades that ended in a gain", () => {
  assert.deepEqual(winRateOf([{ pnl: 5 }, { pnl: -2 }, { pnl: 0 }, { pnl: 1 }]), { wins: 2, total: 4, rate: 0.5 });
});

test("with no finished trades there is no win rate", () => {
  assert.deepEqual(winRateOf([]), { wins: 0, total: 0, rate: null });
});

import assert from "node:assert/strict";
import test from "node:test";
import { evaluatePredict } from "../src/lib/predict/alerts.ts";
import type { LivePosition } from "../src/lib/predict/live.ts";

const pos = (o: Partial<LivePosition>): LivePosition => ({ id: "a", marketId: "m", title: "Will it?", isYes: true, contracts: 10, avg: 0.5, value: 5, pnl: 0, claimable: false, payout: 10, ...o });

test("a position down 30% or more, up 50% or more, or ready to collect raises one alert, once", () => {
  const first = evaluatePredict([pos({ id: "l", value: 3, pnl: -2 }), pos({ id: "g", value: 9, pnl: 3 }), pos({ id: "c", claimable: true }), pos({ id: "q", value: 5.2, pnl: 0.2 })], []);
  assert.deepEqual(first.alerts.map((a) => a.key), ["l:loss", "g:gain", "c:claim"]);
  assert.equal(evaluatePredict([pos({ id: "l", value: 3, pnl: -2 })], first.fired).alerts.length, 0);
});

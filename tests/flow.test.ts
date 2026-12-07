import assert from "node:assert/strict";
import { test } from "node:test";
import { addTrade, summarize, prune, type FlowBuckets } from "../src/lib/perps/flow.ts";

const MIN = 60_000;

test("buys and sells are counted in dollars per minute", () => {
  const b: FlowBuckets = new Map();
  addTrade(b, { side: "B", px: "100", sz: "3", time: 10 * MIN });
  addTrade(b, { side: "A", px: "100", sz: "1", time: 10 * MIN + 5 });
  const s = summarize(b, 11 * MIN, 5 * MIN);
  assert.equal(s?.buyShare, 75);
  assert.equal(s?.minutes, 6);
});

test("unreadable trades are ignored and an empty market has no split", () => {
  const b: FlowBuckets = new Map();
  addTrade(b, { side: "X", px: "1", sz: "1", time: MIN });
  addTrade(b, { side: "B", px: "abc", sz: "1", time: MIN });
  addTrade(b, { side: "B", px: "1", sz: "1" });
  assert.equal(summarize(b, 2 * MIN, 0), null);
});

test("the window is thirty minutes and the covered time is capped at it", () => {
  const b: FlowBuckets = new Map();
  addTrade(b, { side: "A", px: "10", sz: "1", time: 0 });
  addTrade(b, { side: "B", px: "10", sz: "1", time: 40 * MIN });
  const s = summarize(b, 40 * MIN, 0);
  assert.equal(s?.buyShare, 100);
  assert.equal(s?.minutes, 30);
  prune(b, 40 * MIN);
  assert.equal(b.size, 1);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { buyShare, hotMarkets } from "../src/lib/perps/hot.ts";
import type { PerpMarket } from "../src/lib/perps/markets.ts";

const m = (name: string, markPx: number, prevDayPx: number | null, dayVolumeUsd: number): PerpMarket => ({ name, symbol: name, markPx, prevDayPx, dayVolumeUsd, openInterestUsd: 5 }) as PerpMarket;

test("the markets with the most 24h volume come first, with their move; unused ones are left out", () => {
  const out = hotMarkets([m("A", 110, 100, 10), m("B", 50, null, 30), m("C", 1, 1, 0), m("D", 90, 100, 20)], 2);
  assert.deepEqual(out.map((x) => x.name), ["B", "D"]);
  assert.equal(out[0].changePct, null);
  assert.equal(Math.round(out[1].changePct ?? 0), -10);
});

test("the buy share of the latest trades is by dollars", () => {
  assert.equal(buyShare([{ side: "B", px: "10", sz: "3" }, { side: "A", px: "10", sz: "1" }]), 75);
  assert.equal(buyShare([]), null);
  assert.equal(buyShare(null), null);
});

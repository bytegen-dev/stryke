import assert from "node:assert/strict";
import { test } from "node:test";
import { matchPerpMarket } from "../src/lib/perps/match.ts";
import type { PerpMarket } from "../src/lib/perps/markets.ts";

const m = (name: string, symbol: string, markPx: number, dex = ""): PerpMarket => ({ name, symbol, dex, szDecimals: 1, maxLeverage: 10, markPx, oraclePx: markPx, midPx: markPx, buyPx: null, sellPx: null, fundingHourly: 0, prevDayPx: null, dayVolumeUsd: 0, openInterestUsd: 0 });
const list = [m("ETH", "ETH", 3000), m("kPEPE", "kPEPE", 0.01), m("xyz:TSLA", "TSLA", 250, "xyz")];

test("a token with the market's ticker and price gets its market", () => {
  assert.equal(matchPerpMarket(list, "eth", 3050)?.name, "ETH");
  assert.equal(matchPerpMarket(list, "PEPE", 0.0000101)?.name, "kPEPE");
});
test("a lookalike far from the price, an unknown ticker or a stock market gets none", () => {
  assert.equal(matchPerpMarket(list, "ETH", 0.02), null);
  assert.equal(matchPerpMarket(list, "FOO", 3000), null);
  assert.equal(matchPerpMarket(list, "TSLA", 250), null);
  assert.equal(matchPerpMarket(list, "ETH", null), null);
});

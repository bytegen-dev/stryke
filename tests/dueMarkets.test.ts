import assert from "node:assert/strict";
import { test } from "node:test";
import { dueMarkets } from "../src/lib/paper/due.ts";
import { perpFromChain, unopenedAccount } from "../src/lib/paper/positions.ts";
import type { PerpMarket } from "../src/lib/perps/markets.ts";

const NOW = 1_800_000_000;
const px = (v: number) => BigInt(Math.round(v * 1e12));
/** A 250x long on BTC from $47,565 with $1,275 left behind it (the $1,500 put in, less the opening fee). */
const view = (fundingAt = NOW) => ({
  ...unopenedAccount("trader"),
  perps: [perpFromChain({ market: "jup:BTC", side: 0, leverage: 250, szDecimals: 5, maintenancePpm: 2_000, size: 788_403_000n, sizeAtOpen: 788_403_000n, entryPx: px(47_565), marginIn: 1_500_000_000n, margin: 1_275_000_000n, openFee: 225_000_000n, funding: 0n, stopPx: 0n, trims: [], openedAt: BigInt(NOW - 10_800), fundingAt: BigInt(fundingAt) })],
});
const market = (markPx: number) => new Map([["jup:BTC", { name: "jup:BTC", symbol: "BTC", markPx, oraclePx: markPx, midPx: markPx, buyPx: markPx, sellPx: markPx, maxLeverage: 250, szDecimals: 5, fundingHourly: 0, takerFee: 0.0006 } as PerpMarket]]);

test("a position past its liquidation price is due, one above it is not, and funding makes any position due after an hour", () => {
  assert.deepEqual(dueMarkets(view(), market(47_400), NOW), ["jup:BTC"]);
  assert.deepEqual(dueMarkets(view(), market(47_565), NOW), []);
  assert.deepEqual(dueMarkets(view(NOW - 3_700), market(47_565), NOW), ["jup:BTC"]);
  // A market that cannot be priced is left alone.
  assert.deepEqual(dueMarkets(view(), new Map(), NOW), []);
});

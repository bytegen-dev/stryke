import assert from "node:assert/strict";
import { test } from "node:test";
import { addPerps, jupiterFigures } from "../src/lib/perps/overviewSummary.ts";

const DAY = 86_400;
const now = 100 * DAY;

test("Jupiter positions count their collateral and result, and join the other perps", () => {
  const jup = jupiterFigures([{ collateralUsd: 50, openedAt: now - 60, unrealizedPnl: 4 }, { collateralUsd: 100, openedAt: now - 10 * DAY, unrealizedPnl: -20 }], now);
  assert.deepEqual(jup, { value: 134, open: 2, unrealized: -16, pnl: { "24h": 4, "7d": 4, "30d": -16 } });
  const all = addPerps({ value: 1000, open: 1, unrealized: 10, pnl: { "24h": 1, "7d": 2, "30d": 3 } }, jup);
  assert.deepEqual(all, { value: 1134, open: 3, unrealized: -6, pnl: { "24h": 5, "7d": 6, "30d": -13 } });
});

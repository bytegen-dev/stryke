import assert from "node:assert/strict";
import { test } from "node:test";
import { demoWindows } from "../src/lib/paper/windows.ts";

const DAY = 86_400;
const now = 100 * DAY;

test("each window counts what was closed in it and what was opened in it", () => {
  const closed = [{ at: now - 3600, pnl: -10 }, { at: now - 3 * DAY, pnl: 50 }, { at: now - 20 * DAY, pnl: -200 }, { at: now - 40 * DAY, pnl: 999 }, { at: null, pnl: 999 }];
  const open = [{ openedAt: now - 2 * DAY, pnl: 5 }, { openedAt: now - 60, pnl: null }, { openedAt: now - 50 * DAY, pnl: 999 }];
  assert.deepEqual(demoWindows(closed, open, now), { "24h": -10, "7d": 45, "30d": -155 });
});

test("a position held longer than the window adds nothing to it", () => {
  assert.deepEqual(demoWindows([], [{ openedAt: now - 8 * DAY, pnl: -1050 }], now), { "24h": 0, "7d": 0, "30d": -1050 });
});

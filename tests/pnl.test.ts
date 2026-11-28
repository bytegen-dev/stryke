import assert from "node:assert/strict";
import { test } from "node:test";
import type { Trade } from "../src/lib/chain/types.ts";
import { pnlRanges } from "../src/lib/watch/pnl.ts";
import type { PositionView } from "../src/lib/watch/types.ts";

const A = "CoinA1111111111111111111111111111111111111";
const DAY = 86_400;
const NOW = 100 * DAY;
const buy = (tokens: number, amount: number, time: number): Trade => ({ side: "buy", mint: A, tokens, amount, time, signature: `b${time}` });
const sell = (tokens: number, amount: number, time: number): Trade => ({ side: "sell", mint: A, tokens, amount, time, signature: `s${time}` });
const held = (cost: number, value: number | null, openedAt: number): PositionView => ({ mint: A, tokens: 1, cost, openedAt, free: false, value, gainPct: null });

test("a sell counts in the windows that reach back to it", () => {
  // Bought 1000 for 1 SOL long ago, sold half for 3 SOL: 2.5 SOL made, 3 days ago, so in 7d and 30d but not 24h.
  const r = pnlRanges([buy(1000, 1, NOW - 40 * DAY), sell(500, 3, NOW - 3 * DAY)], [], [], NOW);
  assert.equal(r["24h"], 0);
  assert.equal(r["7d"], 2.5);
  assert.equal(r["30d"], 2.5);
});

test("the gain so far on a position counts in the windows its opening falls in", () => {
  const r = pnlRanges([], [], [held(2, 3, NOW - 2 * 3600), held(1, 0.5, NOW - 10 * DAY)], NOW);
  assert.equal(r["24h"], 1); // only the one opened two hours ago: +1
  assert.equal(r["7d"], 1);
  assert.equal(r["30d"], 0.5); // both: +1 and -0.5
});

test("a position with no price adds nothing", () => {
  assert.equal(pnlRanges([], [], [held(2, null, NOW - 3600)], NOW)["24h"], 0);
});

test("a sell of tokens bought before the history starts does not count as all profit", () => {
  // Only 500 of the 1000 tokens sold have a known purchase (1 SOL for 500): of the 4 SOL received, half is matched, so 2 - 1 = 1 SOL made.
  const r = pnlRanges([buy(500, 1, NOW - 5 * DAY), sell(1000, 4, NOW - 2 * DAY)], [], [], NOW);
  assert.equal(r["7d"], 1);
});

import { EMPTY_MEMORY } from "../src/lib/watch/store.ts";
import { toPublic } from "../src/lib/watch/public.ts";
import type { Watch } from "../src/lib/watch/types.ts";

test("a wallet's P&L windows end at its last sync, so the figure does not move with the clock", () => {
  const watch: Watch = {
    id: "w1", accountId: "a1", chain: "solana", wallet: "W".repeat(44), name: "", imported: false, unit: "SOL", rules: {}, memory: structuredClone(EMPTY_MEMORY), view: [], resultToday: 0, utcOffsetMinutes: 0, createdAt: 0,
    state: { trades: [buy(1000, 1, NOW - 5 * DAY), sell(1000, 3, NOW - 3600)], receives: [], newestSig: null, checkedAt: NOW },
  };
  // Today is far later than NOW; reading the windows against today would leave the sell out and show 0.
  assert.equal(toPublic(watch).pnl["24h"], 2);
  assert.deepEqual(toPublic(watch).pnl, toPublic(watch).pnl);
});

test("mapping a list through toPublic gives the same P&L as calling it on each one", () => {
  const w: Watch = {
    id: "w1", accountId: "a1", chain: "solana", wallet: "W".repeat(44), name: "", imported: false, unit: "SOL", rules: {}, memory: structuredClone(EMPTY_MEMORY), view: [], resultToday: 0, utcOffsetMinutes: 0, createdAt: 0,
    state: { trades: [buy(1000, 1, NOW - 40 * DAY), sell(1000, 3, NOW - 20 * DAY)], receives: [], newestSig: null, checkedAt: NOW },
  };
  const direct = toPublic(w).pnl;
  assert.equal(direct["24h"], 0); // the sell is 20 days old
  assert.equal(direct["30d"], 2);
  assert.deepEqual([w, w].map((x) => toPublic(x))[1].pnl, direct);
});

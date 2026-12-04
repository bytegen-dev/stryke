import assert from "node:assert/strict";
import test from "node:test";
import { holdLabel, nearRules, pnlLine, tradeRecord } from "../src/lib/watch/overview.ts";
import type { PositionView } from "../src/lib/watch/types.ts";

const same = (n: number) => n;
const pos = (mint: string, gainPct: number | null, over: Partial<PositionView> = {}): PositionView => ({ mint, tokens: 1, cost: 1, openedAt: 0, free: false, value: gainPct === null ? null : 1 + gainPct / 100, gainPct, ...over });

test("the P&L line starts at zero, holds flat and steps at each sell in the window, and ends at the tile's total", () => {
  const sells = [
    { time: 50, result: 5, unit: "SOL" as const },
    { time: 150, result: 2, unit: "SOL" as const },
    { time: 120, result: -1, unit: "SOL" as const },
    { time: 130, unit: "SOL" as const },
  ];
  assert.deepEqual(pnlLine(sells, 100, 200, 4, same), [
    { x: 100_000, y: 0 },
    { x: 119_999, y: 0 },
    { x: 120_000, y: -1 },
    { x: 149_999, y: -1 },
    { x: 150_000, y: 1 },
    { x: 199_999, y: 1 },
    { x: 200_000, y: 4 },
  ]);
});

test("a sell that cannot be turned into the shared unit is left out of the line, not counted as zero", () => {
  const line = pnlLine([{ time: 150, result: 3, unit: "ETH" }], 100, 200, 0, (n, u) => (u === "ETH" ? null : n));
  assert.deepEqual(line, [{ x: 100_000, y: 0 }, { x: 200_000, y: 0 }]);
});

test("rules: a stop is measured by how far the position has fallen, the next trim by how far it has risen, closest first", () => {
  const near = nearRules([
    { wallet: "w", name: "Main", unit: "SOL", resultToday: 0, rules: { stopAlertPct: 40, trims: [{ atGainPct: 50, sellPct: 25 }, { atGainPct: 100, sellPct: 50 }] }, view: [pos("A", -30), pos("B", 75), pos("C", 10)] },
  ]);
  assert.deepEqual(near.map((r) => [r.mint, r.kind, Number(r.progress.toFixed(2)), r.target]), [
    ["A", "stop", 0.75, -40],
    ["B", "trim", 0.75, 100],
    ["C", "trim", 0.2, 50],
  ]);
});

test("rules: no price, no cost, or past every trim is not listed; a gain is not near a stop", () => {
  const near = nearRules([
    { wallet: "w", name: "Main", unit: "SOL", resultToday: 0, rules: { stopAlertPct: 30, trims: [{ atGainPct: 50, sellPct: 25 }] }, view: [pos("dead", null), pos("free", -20, { cost: 0 }), pos("past", 80), pos("up", 10)] },
  ]);
  assert.deepEqual(near.map((r) => `${r.mint}:${r.kind}`), ["up:trim"]);
});

test("rules: the daily target and the daily loss limit are measured from today's result", () => {
  const up = nearRules([{ wallet: "w", name: "Main", unit: "SOL", resultToday: 3, rules: { dailyTarget: 4, dailyMaxLoss: 2 }, view: [] }]);
  assert.deepEqual(up.map((r) => [r.kind, r.progress, r.target]), [["daily-target", 0.75, 4]]);
  const down = nearRules([{ wallet: "w", name: "Main", unit: "SOL", resultToday: -3, rules: { dailyTarget: 4, dailyMaxLoss: 2 }, view: [] }]);
  assert.deepEqual(down.map((r) => [r.kind, r.progress, r.target]), [["daily-loss", 1.5, -2]]);
});

test("the record counts wins and losses in the window, the best and worst by percent, and the average hold", () => {
  const closed = [
    { mint: "A", result: 2, pct: 40, openedAt: 100, closedAt: 400, unit: "SOL" as const },
    { mint: "B", result: -1, pct: -50, openedAt: 200, closedAt: 300, unit: "SOL" as const },
    { mint: "C", result: 1, pct: 10, openedAt: 300, closedAt: 500, unit: "SOL" as const },
    { mint: "old", result: 9, pct: 900, openedAt: 0, closedAt: 50, unit: "SOL" as const },
  ];
  const r = tradeRecord(closed, 100, same);
  assert.equal(r.count, 3);
  assert.equal(r.wins, 2);
  assert.equal(r.losses, 1);
  assert.equal(r.winRate, 2 / 3);
  assert.deepEqual(r.best, { mint: "A", pct: 40, amount: 2 });
  assert.deepEqual(r.worst, { mint: "B", pct: -50, amount: -1 });
  assert.equal(r.avgHold, (300 + 100 + 200) / 3);
});

test("an empty window has no win rate, no best or worst and no hold", () => {
  const r = tradeRecord([], 0, same);
  assert.deepEqual(r, { count: 0, wins: 0, losses: 0, winRate: null, best: null, worst: null, avgHold: null });
});

test("hold times read short: minutes, then hours, then days", () => {
  assert.equal(holdLabel(20), "under a minute");
  assert.equal(holdLabel(40 * 60), "40 min");
  assert.equal(holdLabel(5 * 3600), "5 h");
  assert.equal(holdLabel(3 * 86_400), "3 days");
});

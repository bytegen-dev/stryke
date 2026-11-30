import assert from "node:assert/strict";
import { test } from "node:test";
import { applyPositions, DEFAULT_TRADES_VIEW, deadCount, isDead, parseTradesView, tradesActiveCount, type PositionRow } from "../src/lib/watch/tradesView.ts";

const row = (mint: string, value: number | null, extra: Partial<PositionRow> = {}): PositionRow => ({ mint, tokens: 1, cost: 1, openedAt: 1, free: false, value, gainPct: value === null ? null : 10, unit: "SOL", wallet: "w", walletName: "w", chain: "solana", ...extra });
const rows = [row("A", 5), row("B", null), row("C", 2), row("D", null, { chain: "ethereum", unit: "ETH" })];

test("dead tokens (no recent price) are left out of the open positions by default", () => {
  assert.equal(isDead(rows[1]), true);
  assert.equal(isDead(rows[0]), false);
  assert.deepEqual(applyPositions(rows, DEFAULT_TRADES_VIEW, {}).map((p) => p.mint), ["A", "C"]);
});

test("showing dead tokens brings them back, and counts as a change from the plain list", () => {
  const v = { ...DEFAULT_TRADES_VIEW, showDead: true };
  assert.deepEqual(applyPositions(rows, v, {}).map((p) => p.mint).sort(), ["A", "B", "C", "D"]);
  assert.equal(tradesActiveCount(DEFAULT_TRADES_VIEW), 0);
  assert.equal(tradesActiveCount(v), 1);
});

test("dead tokens are counted per chain chosen, and the saved view reads back safely", () => {
  assert.equal(deadCount(rows), 2);
  assert.equal(deadCount(rows, { ...DEFAULT_TRADES_VIEW, chains: ["ethereum"] }), 1);
  assert.equal(parseTradesView({ showDead: true }).showDead, true);
  assert.equal(parseTradesView({ showDead: "yes" }).showDead, false);
  assert.equal(parseTradesView(null).showDead, false);
  assert.equal(parseTradesView({ filters: ["profit"] }).showDead, false); // a view saved before this existed keeps them hidden
});

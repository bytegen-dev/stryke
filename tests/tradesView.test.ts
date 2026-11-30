import assert from "node:assert/strict";
import { test } from "node:test";
import { applyPositions, DEFAULT_TRADES_VIEW, deadCount, dustCount, DUST_USD, hiddenCount, isDead, isDust, positionKey, parseTradesView, tradesActiveCount, type PositionRow } from "../src/lib/watch/tradesView.ts";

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

// SOL is 100 dollars, ETH 2000.
const usd = (unit: string) => (unit === "SOL" ? 100 : unit === "ETH" ? 2000 : null);

test("dust is a priced position worth under half a dollar, and it is left out by default", () => {
  const all = [row("A", 5), row("DUST", 0.004), row("ZERO", 0), row("EDGE", 0.005), row("DEAD", null), row("E", 0.0002, { chain: "ethereum", unit: "ETH" })];
  assert.equal(DUST_USD, 0.5);
  assert.deepEqual(all.map((p) => isDust(p, usd)), [false, true, true, false, false, true]); // 0.005 SOL is exactly 50 cents: kept
  assert.deepEqual(applyPositions(all, DEFAULT_TRADES_VIEW, {}, usd).map((p) => p.mint), ["A", "EDGE"]);
  assert.deepEqual(applyPositions(all, { ...DEFAULT_TRADES_VIEW, showDust: true }, {}, usd).map((p) => p.mint).sort(), ["A", "DUST", "E", "EDGE", "ZERO"]);
  assert.equal(dustCount(all, usd), 3);
  assert.equal(dustCount(all, usd, { ...DEFAULT_TRADES_VIEW, chains: ["ethereum"] }), 1);
});

test("with no price for the coin a position cannot be called dust, and showing dust counts as a change", () => {
  assert.equal(isDust(row("X", 0.0001), () => null), false);
  assert.equal(isDust(row("X", 0.0001)), false);
  assert.equal(tradesActiveCount({ ...DEFAULT_TRADES_VIEW, showDust: true }), 1);
  assert.equal(parseTradesView({ showDust: true }).showDust, true);
  assert.equal(parseTradesView({ showDust: 1 }).showDust, false);
  assert.equal(parseTradesView({ showDead: true }).showDust, false); // a view saved before dust existed keeps it hidden
});

test("a position the person hides is left out until they ask for hidden ones, per wallet", () => {
  const a = row("A", 5, { wallet: "w1" });
  const a2 = row("A", 5, { wallet: "w2" });
  const b = row("B", 3, { wallet: "w1" });
  const all = [a, a2, b];
  const v = { ...DEFAULT_TRADES_VIEW, hidden: [positionKey(a)] };
  assert.equal(positionKey(a), "w1:A");
  assert.deepEqual(applyPositions(all, v, {}, usd).map(positionKey), ["w2:A", "w1:B"]); // the same token in another wallet stays
  assert.deepEqual(applyPositions(all, { ...v, showHidden: true }, {}, usd).map(positionKey).sort(), ["w1:A", "w1:B", "w2:A"]);
  assert.equal(hiddenCount(all, v), 1);
  assert.equal(tradesActiveCount({ ...DEFAULT_TRADES_VIEW, showHidden: true }), 1);
  assert.equal(tradesActiveCount(v), 0); // hiding one is not a filter being on
});

test("hidden positions are kept safely in a saved view", () => {
  assert.deepEqual(parseTradesView({ hidden: ["w:A", "w:A", 5, null, "w:B"] }).hidden, ["w:A", "w:B"]);
  assert.deepEqual(parseTradesView({ hidden: "nope" }).hidden, []);
  assert.deepEqual(parseTradesView({ filters: ["profit"] }).hidden, []); // a view saved before this existed
  assert.equal(parseTradesView({ showHidden: true }).showHidden, true);
  assert.equal(parseTradesView({ showHidden: 1 }).showHidden, false);
});

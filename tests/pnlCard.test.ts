import assert from "node:assert/strict";
import { test } from "node:test";
import { heldFor, positionCard, pctText } from "../src/lib/pnlCard.ts";

const fmt = (n: number) => `${n.toFixed(2)} SOL`;
const base = { mint: "Mint1111111111111111111111111111111111111111", cost: 2, value: 3, gainPct: 50, openedAt: 100, unit: "SOL" };

test("a position becomes a card with its gain and amounts, and none when there is no gain to show", () => {
  const c = positionCard(base, { symbol: "BONK", name: "Bonk", logo: null }, { paper: true, fmt: fmt as never, hide: false })!;
  assert.deepEqual([c.symbol, c.pct, c.put, c.worth, c.kind, c.paper], ["BONK", 50, "2.00 SOL", "3.00 SOL", "position", true]);
  assert.equal(positionCard({ ...base, cost: 0 }, undefined, { paper: false, fmt: fmt as never, hide: false }), null); // received free: no cost to measure from
  assert.equal(positionCard({ ...base, value: null }, undefined, { paper: false, fmt: fmt as never, hide: false }), null); // no price
  assert.equal(positionCard({ ...base, gainPct: null }, undefined, { paper: false, fmt: fmt as never, hide: false }), null);
  assert.equal(positionCard({ ...base, gainPct: Number.NaN }, undefined, { paper: false, fmt: fmt as never, hide: false }), null);
});

test("hidden balances leave the amounts off the card, and a missing name falls back to the address", () => {
  const c = positionCard(base, undefined, { paper: false, fmt: fmt as never, hide: true })!;
  assert.deepEqual([c.put, c.worth, c.symbol], [null, null, "Mint"]);
});

test("the gain is written with its sign, and the hold time in words", () => {
  assert.equal(pctText(128.4), "+128%");
  assert.equal(pctText(-34.5), "-34.5%");
  assert.equal(heldFor(0, 3 * 86400, 0), "3d");
  assert.equal(heldFor(null, 5, 10), null);
  assert.equal(heldFor(100, null, 100), "just now");
});

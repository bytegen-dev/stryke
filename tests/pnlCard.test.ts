import assert from "node:assert/strict";
import { test } from "node:test";
import { heldFor, markOutline, positionCard, pctText, type Doodle } from "../src/lib/pnlCard.ts";

const base = { mint: "Mint1111111111111111111111111111111111111111", cost: 2, value: 3, gainPct: 50, openedAt: 100, unit: "SOL" };

test("a position becomes a card with its gain and amounts, and none when there is no gain to show", () => {
  const c = positionCard(base, { symbol: "BONK", name: "Bonk", logo: null }, { paper: true, hide: false })!;
  assert.deepEqual([c.symbol, c.pct, c.put, c.worth, c.unit, c.kind, c.paper], ["BONK", 50, 2, 3, "SOL", "position", true]);
  assert.equal(positionCard({ ...base, cost: 0 }, undefined, { paper: false, hide: false }), null); // received free: no cost to measure from
  assert.equal(positionCard({ ...base, value: null }, undefined, { paper: false, hide: false }), null); // no price
  assert.equal(positionCard({ ...base, gainPct: null }, undefined, { paper: false, hide: false }), null);
  assert.equal(positionCard({ ...base, gainPct: Number.NaN }, undefined, { paper: false, hide: false }), null);
});

test("hidden balances leave the amounts off the card, and a missing name falls back to the address", () => {
  const c = positionCard(base, undefined, { paper: false, hide: true })!;
  assert.deepEqual([c.put, c.worth, c.symbol], [null, null, "Mint"]);
});

test("the gain is written with its sign, and the hold time in words", () => {
  assert.equal(pctText(128.4), "+128%");
  assert.equal(pctText(-34.5), "-34.5%");
  assert.equal(heldFor(0, 3 * 86400, 0), "3d");
  assert.equal(heldFor(null, 5, 10), null);
  assert.equal(heldFor(100, null, 140), "40s");
  assert.equal(heldFor(0, 3 * 86400 + 4 * 3600, 0), "3d 4h");
  assert.equal(heldFor(0, 5 * 3600 + 12 * 60, 0), "5h 12m");
});

test("no doodle mark carries the icon set's full-square frame, which would be drawn as a border around it", () => {
  const all: Doodle[] = ["solana", "hyperliquid", "ethereum", "base", "bnb", "arbitrum", "robinhood", "elysium"];
  for (const d of all) {
    const outline = markOutline(d);
    assert.ok(outline.length > 50, `${d} has an outline`);
    assert.doesNotMatch(outline, /M0 0h24v24H0z|M24 0H0v24h24z/, `${d} has no frame`);
  }
});

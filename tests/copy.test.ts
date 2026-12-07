import assert from "node:assert/strict";
import { test } from "node:test";
import { decide, parseSettings, QUIET_SKIPS, readDir, type CopySettings } from "../src/lib/perps/copy.ts";
import type { LiveFill } from "../src/lib/perps/hyperliquid.ts";
import type { PerpMarket } from "../src/lib/perps/markets.ts";

const btc = { name: "BTC", symbol: "BTC", maxLeverage: 40 } as PerpMarket;
const markets = new Map([["BTC", btc]]);
const S: CopySettings = { sizing: "ratio", amount: 5_000, leverage: 10, maxEntry: 1_000, skip: [] };
const fill = (o: Partial<LiveFill>): LiveFill => ({ coin: "BTC", px: 50_000, size: 1, dir: "Open Long", closedPnl: 0, fee: 0, time: 1, oid: 1, tid: 1, startPosition: 0, liquidation: false, ...o });

test("directions are read, and spot is not a perps trade", () => {
  assert.deepEqual(readDir("Open Long"), { closes: null, opens: "long" });
  assert.deepEqual(readDir("Short > Long"), { closes: "short", opens: "long" });
  assert.equal(readDir("Buy"), null);
});

test("an open is sized by the share of the lead's account, at our leverage, up to the cap", () => {
  // Lead has $100,000 and buys $50,000 of BTC: 5% of it is $2,500 of notional, $250 of margin at 10x.
  const d = decide(fill({ size: 1 }), 100_000, S, markets, null, true);
  assert.deepEqual(d.orders, [{ action: "open", market: "BTC", side: "long", margin: 250, leverage: 10 }]);
  // A much larger lead entry is held to the cap on one entry.
  const big = decide(fill({ size: 100 }), 100_000, S, markets, null, true);
  assert.equal((big.orders[0] as { margin: number }).margin, 1_000);
  // Leverage is cut to the market's highest.
  assert.equal((decide(fill({}), 100_000, { ...S, leverage: 50 }, markets, null, true).orders[0] as { leverage: number }).leverage, 40);
});

test("a fixed copy puts the same margin into each lead order, once", () => {
  const f: CopySettings = { ...S, sizing: "fixed", amount: 200 };
  assert.equal((decide(fill({}), 100_000, f, markets, null, true).orders[0] as { margin: number }).margin, 200);
  assert.deepEqual(decide(fill({}), 100_000, f, markets, "long", false).orders, []);
});

test("a close closes the same share of the position as the lead closed", () => {
  const d = decide(fill({ dir: "Close Long", size: 0.25, startPosition: 1 }), 100_000, S, markets, "long", true);
  assert.deepEqual(d.orders, [{ action: "close", market: "BTC", fraction: 0.25 }]);
  // Nothing to close when we do not hold that side.
  assert.deepEqual(decide(fill({ dir: "Close Long", size: 0.25, startPosition: 1 }), 100_000, S, markets, null, true).orders, []);
});

test("a flip closes the whole position and opens the other side with what is left", () => {
  const d = decide(fill({ dir: "Long > Short", size: 3, startPosition: 1 }), 100_000, S, markets, "long", true);
  assert.equal(d.orders.length, 2);
  assert.deepEqual(d.orders[0], { action: "close", market: "BTC", fraction: 1 });
  assert.equal((d.orders[1] as { side: string }).side, "short");
});

test("markets we cannot trade, a list of skipped markets and an opposite position are not opened", () => {
  assert.equal(decide(fill({ coin: "FOO" }), 100_000, S, markets, null, true).orders.length, 0);
  assert.equal(decide(fill({}), 100_000, { ...S, skip: ["BTC"] }, markets, null, true).orders.length, 0);
  assert.equal(decide(fill({}), 100_000, S, markets, "short", true).orders.length, 0);
});

test("settings are read with bounds and defaults", () => {
  assert.equal(parseSettings({ amount: 5 }).ok, false);
  const ok = parseSettings({ amount: 500, skip: [" DOGE ", 4] });
  assert.ok(ok.ok && ok.value.leverage === 5 && ok.value.maxEntry === 500 && ok.value.skip.length === 1 && ok.value.skip[0] === "DOGE");
  assert.equal(parseSettings({ amount: 500, leverage: 0 }).ok, false);
});

test("an entry too small for the market to take is passed over quietly", () => {
  const d = decide(fill({ size: 0.0001 }), 100_000, S, markets, null, true);
  assert.deepEqual(d.orders, []);
  assert.equal(d.skipped, "Too small to copy.");
  assert.ok(QUIET_SKIPS.includes(d.skipped ?? ""));
});

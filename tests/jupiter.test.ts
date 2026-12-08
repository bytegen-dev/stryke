import assert from "node:assert/strict";
import { test } from "node:test";
import { JUPITER_ASSETS, JUPITER_FEE, parseJupiterPrices } from "../src/lib/perps/jupiter.ts";
import { tradingViewSymbol } from "../src/lib/perps/tradingView.ts";
import { TAKER_FEE, closePosition, newAccount, openPosition } from "../src/lib/perps/paper.ts";

const prices = Object.fromEntries(JUPITER_ASSETS.map((a, i) => [a.mint, { usdPrice: [150, 3000, 90000, 770, 2.9, 450, 58, 0.2][i], priceChange24h: 2 }]));

test("Jupiter prices become SOL, ETH and BTC markets with Jupiter's fee", () => {
  const m = parseJupiterPrices(prices);
  assert.deepEqual(m.map((x) => x.name), ["SOL", "ETH", "BTC", "ZEC", "NEAR", "BNB", "HYPE", "JUP"]);
  assert.equal(m[0].maxLeverage, 250);
  assert.equal(m[3].maxLeverage, 50);
  assert.equal(m[0].takerFee, JUPITER_FEE);
  assert.notEqual(JUPITER_FEE, TAKER_FEE);
});

test("a market with no price is left out, and junk gives nothing", () => {
  assert.equal(parseJupiterPrices({ [JUPITER_ASSETS[0].mint]: { usdPrice: 150 } }).length, 1);
  assert.deepEqual(parseJupiterPrices(null), []);
});

test("the demo charges Jupiter's fee, not the default one", () => {
  const sol = parseJupiterPrices(prices)[0];
  const r = openPosition(newAccount(0), { market: "SOL", side: "long", margin: 100, leverage: 10 }, sol, 1);
  assert.ok(r.ok);
  if (!r.ok) return;
  const notional = r.value.position.size * r.value.position.entryPx;
  assert.ok(Math.abs(r.value.account.balance - (10_000 - notional / 10 - notional * JUPITER_FEE)) < 1e-6);
  const c = closePosition(r.value.account, r.value.position.id, 1, sol, 2);
  assert.ok(c.ok);
});

test("Jupiter markets are charted as the crypto perpetual, not as a market cap", () => {
  const [sol] = parseJupiterPrices(prices);
  assert.equal(tradingViewSymbol(sol), "BINANCE:SOLUSDT.P");
});

import { withLivePrices } from "../src/lib/perps/jupiter.ts";
test("markets outside the pool take Hyperliquid's live price; the pool's keep Jupiter's", () => {
  const mk = (name: string, px: number) => ({ name, symbol: name, dex: "jupiter", szDecimals: 3, maxLeverage: 50, markPx: px, oraclePx: px, midPx: px, buyPx: px, sellPx: px, fundingHourly: 0, prevDayPx: px, dayVolumeUsd: 0, openInterestUsd: 0 });
  const out = withLivePrices([mk("BNB", 449), mk("SOL", 60), mk("ZEC", 5)], [mk("BNB", 610), mk("SOL", 99)]);
  assert.equal(out[0].markPx, 610);
  assert.equal(out[1].markPx, 60);
  assert.equal(out[2].markPx, 5);
});

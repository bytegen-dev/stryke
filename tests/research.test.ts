import assert from "node:assert/strict";
import { test } from "node:test";
import { candleAt, executionReport, type Fill, type MinuteCandle } from "../src/lib/research/execution.ts";
import { compareFunding, diverges, fundingApr, basisPct } from "../src/lib/research/funding.ts";
import { breakEvenRatios, feeFromName, impermanentLoss, planPosition } from "../src/lib/research/lp.ts";
import { pickTokenized, premiumPct, usMarketOpen } from "../src/lib/research/premium.ts";
import type { PerpMarket } from "../src/lib/perps/markets.ts";

const near = (a: number, b: number, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} is not ${b}`);

test("execution: a buy above the minute's middle price costs the gap, a sell below it too", () => {
  const candles = new Map<string, MinuteCandle[]>([["M", [{ t: 600, o: 0.09, h: 0.098, l: 0.089, c: 0.095 }]]]);
  const fills: Fill[] = [
    { signature: "a", mint: "M", side: "buy", tokens: 10, amount: 1, time: 630 },
    { signature: "b", mint: "M", side: "sell", tokens: 10, amount: 0.9, time: 659 },
  ];
  const r = executionReport(fills, candles);
  const buy = r.rows.find((x) => x.signature === "a")!;
  const sell = r.rows.find((x) => x.signature === "b")!;
  near(buy.marketPrice, 0.0925);
  near(buy.costSol, 0.075);
  near(buy.costPct, (0.075 / 0.925) * 100);
  assert.equal(buy.insideRange, false);
  near(sell.costSol, 0.025);
  assert.equal(sell.insideRange, true);
  near(r.totals.costSol, 0.1);
  near(r.totals.notionalSol, 1.85);
  assert.equal(r.totals.outsideRange, 1);
  near(r.totals.outsideRangeCostSol, 0.075);
});

test("execution: a fill that beat the market has a negative cost, and unusable fills are counted, not guessed", () => {
  const candles = new Map<string, MinuteCandle[]>([["M", [{ t: 0, o: 1, h: 1.2, l: 0.8, c: 1 }]]]);
  const r = executionReport(
    [
      { signature: "good", mint: "M", side: "buy", tokens: 10, amount: 9, time: 10 },
      { signature: "late", mint: "M", side: "buy", tokens: 10, amount: 10, time: 500 },
      { signature: "zero", mint: "M", side: "buy", tokens: 0, amount: 10, time: 10 },
    ],
    candles,
  );
  assert.equal(r.rows.length, 1);
  near(r.rows[0].costSol, -1);
  assert.deepEqual(r.skipped, { noCandle: 1, badFill: 1 });
  assert.equal(candleAt(candles.get("M")!, 59)?.t, 0);
  assert.equal(candleAt(candles.get("M")!, 60), null);
  assert.equal(executionReport([], new Map()).totals.costPct, null);
});

const market = (name: string, symbol: string, hourly: number, oi: number, mark = 100, oracle = 100): PerpMarket => ({ name, symbol, markPx: mark, oraclePx: oracle, fundingHourly: hourly, openInterestUsd: oi, dayVolumeUsd: 1 } as PerpMarket);

test("funding: yearly rate, basis and the gap between venues", () => {
  near(fundingApr(0.00001), 8.76);
  near(basisPct(101, 100), 1);
  assert.equal(basisPct(100, 0), 0);
  const rows = compareFunding({
    hyperliquid: [market("SOL", "SOL", 0.00001, 1_000_000), market("xyz:TSLA", "TSLA", 0, 1_000_000)],
    jupiter: [market("SOL", "SOL", 0.00005, 500_000)],
    phoenix: [market("SOL", "SOL", 0.0009, 10)],
  });
  const sol = rows.find((r) => r.symbol === "SOL")!;
  assert.equal(sol.quotes.length, 2);
  near(sol.spreadPts!, fundingApr(0.00005) - fundingApr(0.00001));
  assert.equal(sol.shortOn, "SOL");
  assert.equal(rows[0].symbol, "SOL");
  assert.equal(rows.find((r) => r.symbol === "TSLA")!.spreadPts, null);
  assert.equal(diverges(sol, 30), true);
  assert.equal(diverges(sol, 40), false);
  assert.equal(diverges(rows.find((r) => r.symbol === "TSLA")!, 0), false);
});

test("lp: impermanent loss matches the known values", () => {
  near(impermanentLoss(1), 0);
  near(impermanentLoss(4), -0.2);
  near(impermanentLoss(0.25), -0.2);
  near(impermanentLoss(2), 2 * Math.SQRT2 / 3 - 1);
  assert.equal(impermanentLoss(-1), 0);
});

test("lp: the break-even moves are where impermanent loss equals the fees", () => {
  const [down, up] = breakEvenRatios(0.2)!;
  near(down, 0.25);
  near(up, 4);
  near(impermanentLoss(down), -0.2);
  near(impermanentLoss(up), -0.2);
  assert.deepEqual(breakEvenRatios(0), [1, 1]);
  assert.equal(breakEvenRatios(1), null);
});

test("lp: fees use the position's share of the pool, and loss comes from the price change", () => {
  const day = 86_400;
  const pool = { name: "A / B 0.30%", address: "p", tvlUsd: 1_000_000, feeRate: 0.003, days: [{ t: 0, close: 1, volumeUsd: 100_000 }, { t: day, close: 2, volumeUsd: 100_000 }, { t: 2 * day, close: 4, volumeUsd: 100_000 }] };
  const r = planPosition(pool, 10_000)!;
  const share = 10_000 / 1_010_000;
  near(r.feesUsd, 300_000 * 0.003 * share);
  near(r.impermanentLossUsd, -2_000);
  near(r.netUsd, r.feesUsd - 2_000);
  near(r.priceChangePct, 300);
  near(r.feeAprPct, (r.feesUsd / 10_000) * (365 / 3) * 100);
  assert.equal(planPosition({ ...pool, days: pool.days.slice(0, 1) }, 10_000), null);
  assert.equal(planPosition({ ...pool, tvlUsd: 0 }, 10_000), null);
  assert.equal(feeFromName("SOL / USDC 0.25%"), 0.0025);
  assert.equal(feeFromName("SOL / USDC"), null);
});

test("premium: a tokenized stock is the deepest Solana pool with the ticker and an x, and thin pools are refused", () => {
  const pairs = [
    { chainId: "solana", baseToken: { address: "THIN", symbol: "TSLAx", name: "Tesla" }, priceUsd: "300", liquidity: { usd: 1_000 }, url: "u1" },
    { chainId: "solana", baseToken: { address: "DEEP", symbol: "TSLAx", name: "Tesla xStock" }, priceUsd: "310", liquidity: { usd: 500_000 }, url: "u2" },
    { chainId: "base", baseToken: { address: "EVM", symbol: "TSLAx" }, priceUsd: "299", liquidity: { usd: 9_000_000 } },
    { chainId: "solana", baseToken: { address: "OTHER", symbol: "TSLA" }, priceUsd: "305", liquidity: { usd: 9_000_000 } },
  ];
  assert.equal(pickTokenized(pairs, "tsla")?.mint, "DEEP");
  assert.equal(pickTokenized(pairs.slice(0, 1), "TSLA"), null);
  assert.equal(pickTokenized(pairs, "NVDA"), null);
  near(premiumPct(310, 300)!, (10 / 300) * 100);
  near(premiumPct(285, 300)!, -5);
  assert.equal(premiumPct(0, 300), null);
  assert.equal(premiumPct(300, NaN), null);
});

test("premium: the US market is open on weekday market hours in New York time only", () => {
  assert.equal(usMarketOpen(new Date("2026-12-09T15:00:00Z")), true); // Wed 10:00 ET
  assert.equal(usMarketOpen(new Date("2026-12-09T14:29:00Z")), false); // 09:29 ET
  assert.equal(usMarketOpen(new Date("2026-12-09T22:00:00Z")), false); // 17:00 ET
  assert.equal(usMarketOpen(new Date("2026-12-12T15:00:00Z")), false); // Saturday
});

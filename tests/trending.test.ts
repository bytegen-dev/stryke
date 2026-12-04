import assert from "node:assert/strict";
import { test } from "node:test";
import { parseTrending, sparkFromChanges } from "../src/lib/tokens/trending.ts";

const WSOL = "So11111111111111111111111111111111111111112";
const pool = (name: string, mint: string, over: Record<string, unknown> = {}) => ({
  attributes: { name, address: `pool-${mint}`, base_token_price_usd: "0.0004186", market_cap_usd: null, fdv_usd: "414507.4", price_change_percentage: { h24: "8.467" }, reserve_in_usd: "54564.2", ...over },
  relationships: { base_token: { data: { id: `solana_${mint}` } } },
});

test("trending pools become tokens: the first pool of each, the symbol from its name, the market cap or else its fully diluted value", () => {
  const out = parseTrending({ data: [pool("WINSTON / SOL", "mintA"), pool("WINSTON / USDC", "mintA"), pool("TRUMP / USDC", "mintB", { market_cap_usd: "216699373.08", base_token_price_usd: "0.7374" })] });
  assert.deepEqual(out.map((t) => [t.mint, t.symbol, t.marketCap, t.change24h]), [
    ["mintA", "WINSTON", 414507.4, 8.467],
    ["mintB", "TRUMP", 216699373.08, 8.467],
  ]);
  assert.equal(out[0].priceUsd, 0.0004186);
});

test("money coins, pools with no real liquidity, odd prices and broken rows are left out, and no more than asked for", () => {
  const rows = [
    pool("SOL / USDC", WSOL),
    pool("USDC / SOL", "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"),
    pool("DUST / SOL", "dust", { reserve_in_usd: "120" }),
    pool("FREE / SOL", "free", { base_token_price_usd: "0" }),
    pool("NAN / SOL", "nan", { base_token_price_usd: "abc" }),
    { attributes: { name: "X / SOL" } },
    null,
    pool("ONE / SOL", "one"),
    pool("TWO / SOL", "two"),
    pool("THREE / SOL", "three"),
  ];
  assert.deepEqual(parseTrending({ data: rows }, 2).map((t) => t.symbol), ["ONE", "TWO"]);
  assert.deepEqual(parseTrending({ data: rows }).map((t) => t.symbol), ["ONE", "TWO", "THREE"]);
  for (const junk of [null, {}, { data: "x" }, []]) assert.deepEqual(parseTrending(junk), []);
});

test("the prices behind today's are worked out from its changes: up 50% over six hours means a third lower six hours ago", () => {
  const spark = sparkFromChanges(150, { h24: "200", h6: "50", h1: "0", m30: "-50", m15: "x", m5: null });
  // 24h ago: 150 / 3 = 50, 6h ago: 150 / 1.5 = 100, 1h ago: 150, 30m ago: 150 / 0.5 = 300, then now. The two with no usable change are skipped.
  assert.deepEqual(spark, [50, 100, 150, 300, 150]);
});

test("a change that would mean a price of nothing is skipped, and with fewer than two there is no line", () => {
  assert.deepEqual(sparkFromChanges(1, { h24: "-100", h6: "-150", h1: "10", m5: "5" }).length, 3);
  assert.deepEqual(sparkFromChanges(1, { h24: "-100", h6: "10" }), []);
  assert.deepEqual(sparkFromChanges(1, undefined), []);
});

test("a parsed token carries its prices behind it", () => {
  const [t] = parseTrending({ data: [pool("WINSTON / SOL", "mintA", { base_token_price_usd: "2", price_change_percentage: { h24: "100", h6: "0", h1: "0" } })] });
  assert.deepEqual(t.spark, [1, 2, 2, 2]);
});

test("other networks: only that network's tokens, its money coins skipped whatever their case, and each token's picture from what was included", () => {
  const evm = (name: string, addr: string) => ({
    attributes: { name, address: `pool-${addr}`, base_token_price_usd: "1.5", market_cap_usd: "1000000", price_change_percentage: { h24: "3" }, reserve_in_usd: "90000" },
    relationships: { base_token: { data: { id: `base_${addr}` } } },
  });
  const json = {
    data: [evm("WETH / USDC", "0x4200000000000000000000000000000000000006"), evm("BRETT / WETH", "0xaaa"), evm("TOSHI / WETH", "0xbbb"), pool("WINSTON / SOL", "mintA")],
    included: [
      { id: "base_0xaaa", type: "token", attributes: { image_url: "https://assets.example/brett.png" } },
      { id: "base_0xbbb", type: "token", attributes: { image_url: "missing.png" } },
    ],
  };
  const out = parseTrending(json, 12, "base", new Set(["0x4200000000000000000000000000000000000006".toUpperCase().replace("0X", "0x")]));
  assert.deepEqual(out.map((t) => [t.mint, t.symbol, t.logo]), [
    ["0xaaa", "BRETT", "https://assets.example/brett.png"],
    ["0xbbb", "TOSHI", null],
  ]);
});

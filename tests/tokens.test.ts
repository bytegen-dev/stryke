import assert from "node:assert/strict";
import { test } from "node:test";
import { changeOver, isRange, parseOhlcv } from "../src/lib/tokens/chart.ts";
import { fmtChange, fmtCompactUsd, fmtPrice } from "../src/lib/tokens/format.ts";
import { buildTokenInfo, type DexPair } from "../src/lib/tokens/info.ts";
import { isMint, parseSearch, type DexSearchPair } from "../src/lib/tokens/search.ts";

const A = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"; // a real-looking mint
const B = "So11111111111111111111111111111111111111112";

const pair = (over: Partial<DexSearchPair> & { mint?: string } = {}): DexSearchPair => ({
  chainId: "solana",
  baseToken: { address: over.mint ?? A, name: "Bonk", symbol: "BONK" },
  priceUsd: "0.00002",
  liquidity: { usd: 100_000 },
  volume: { h24: 5_000 },
  marketCap: 1_000_000,
  info: { imageUrl: "https://img.example/bonk.png" },
  ...over,
});

test("search groups pools into one token, adds their liquidity, and takes the price from the deepest pool", () => {
  const hits = parseSearch([pair({ priceUsd: "0.1", liquidity: { usd: 1000 } }), pair({ priceUsd: "0.2", liquidity: { usd: 9000 } })], "bonk");
  assert.equal(hits.length, 1);
  assert.equal(hits[0].liquidityUsd, 10_000);
  assert.equal(hits[0].priceUsd, 0.2);
  assert.equal(hits[0].volume24h, 10_000);
});

test("search drops other chains, tiny pools and hits that do not match the words typed, and ranks the closest match first", () => {
  const hits = parseSearch(
    [
      pair({ chainId: "ethereum", mint: "0x" + "a".repeat(40) }),
      pair({ mint: B, liquidity: { usd: 100 } }), // too small
      { ...pair({ mint: "Mint2222222222222222222222222222222222222222" }), baseToken: { address: "Mint2222222222222222222222222222222222222222", name: "Other", symbol: "OTH" } },
      { ...pair({ mint: "Mint3333333333333333333333333333333333333333" }), baseToken: { address: "Mint3333333333333333333333333333333333333333", name: "Super Bonk Inu", symbol: "SBI" }, liquidity: { usd: 900_000 } },
      pair(),
    ],
    "bonk",
  );
  assert.deepEqual(hits.map((h) => h.symbol), ["BONK", "SBI"]); // the exact ticker before the bigger partial match
});

test("a pasted address is found even in a small pool, and an address is recognised as one", () => {
  assert.equal(parseSearch([pair({ liquidity: { usd: 50 } })], A).length, 1);
  assert.ok(isMint(A));
  assert.ok(!isMint("bonk"));
  assert.ok(!isMint("0x" + "a".repeat(40)));
});

test("token details come from the deepest pool, add up the rest, and keep only https links", () => {
  const pairs: DexPair[] = [
    { chainId: "solana", baseToken: { address: A, name: "Bonk", symbol: "BONK" }, quoteToken: { symbol: "SOL" }, dexId: "raydium", pairAddress: "P1", priceUsd: "0.5", priceChange: { h24: 12.5, h1: -1 }, liquidity: { usd: 5000 }, volume: { h24: 100 }, marketCap: 10, fdv: 20, pairCreatedAt: 2_000_000, info: { websites: [{ url: "http://insecure.example" }, { url: "https://bonk.example" }], socials: [{ type: "twitter", url: "https://x.com/bonk" }, { type: "telegram", url: "javascript:alert(1)" }] } },
    { chainId: "solana", baseToken: { address: A, name: "Bonk", symbol: "BONK" }, quoteToken: { symbol: "USDC" }, dexId: "orca", pairAddress: "P2", priceUsd: "0.6", priceChange: { h24: 9 }, liquidity: { usd: 9000 }, volume: { h24: 400 }, pairCreatedAt: 1_000_000 },
    { chainId: "solana", baseToken: { address: B }, liquidity: { usd: 1e9 } }, // another token
  ];
  const t = buildTokenInfo(pairs, A)!;
  assert.equal(t.priceUsd, 0.6);
  assert.equal(t.change.h24, 9);
  assert.equal(t.liquidityUsd, 14_000);
  assert.equal(t.volume24h, 500);
  assert.equal(t.pools, 2);
  assert.equal(t.topPool?.address, "P2");
  assert.equal(t.createdAt, 1_000_000);
  assert.deepEqual(t.links, [{ label: "Website", url: "https://bonk.example" }, { label: "X", url: "https://x.com/bonk" }]);
  assert.equal(buildTokenInfo(pairs, "NoSuchMint11111111111111111111111111111111"), null);
});

test("candles become points oldest first, and bad rows are dropped", () => {
  const pts = parseOhlcv({ data: { attributes: { ohlcv_list: [[200, 1, 2, 0.5, 1.5, 9], [100, 1, 1, 1, 1, 1], [300, 0, 0, 0, 0, 0], ["x", 1, 1, 1, 1], "junk"] } } });
  assert.deepEqual(pts, [{ x: 100_000, y: 1, o: 1, h: 1, l: 1, v: 1 }, { x: 200_000, y: 1.5, o: 1, h: 2, l: 0.5, v: 9 }]);
  assert.deepEqual(parseOhlcv(null), []);
  assert.equal(changeOver(pts), 50);
  assert.equal(changeOver([pts[0]]), null);
  assert.ok(isRange("7D") && !isRange("9Y"));
});

test("prices keep enough digits to be read, and big numbers are short", () => {
  assert.equal(fmtPrice(1234.5), "$1,235");
  assert.equal(fmtPrice(70.678), "$70.68");
  assert.equal(fmtPrice(0.1234567), "$0.1235");
  assert.equal(fmtPrice(0.00001234), "$0.00001234");
  assert.equal(fmtPrice(null), "n/a");
  assert.equal(fmtCompactUsd(1_250_000), "$1.25M");
  assert.equal(fmtCompactUsd(0), "n/a");
  assert.equal(fmtChange(12.345), "+12.3%");
  assert.equal(fmtChange(-4.5), "-4.50%");
  assert.equal(fmtChange(250.4), "+250%");
});

import { capOf } from "../src/lib/tokens/info.ts";

test("market cap and fully diluted value are the deepest pool's, not the biggest figure any pool reports", () => {
  const pool = (address: string, liq: number, cap: number | undefined, fdv: number | undefined): DexPair => ({ chainId: "solana", baseToken: { address: A, name: "Ant", symbol: "ANT" }, quoteToken: { symbol: "USDC" }, dexId: "x", pairAddress: address, priceUsd: "100", liquidity: { usd: liq }, marketCap: cap, fdv });
  // The deepest pool says 1.57M; one odd small pool says 3.52M. The odd one must not win.
  const t = buildTokenInfo([pool("odd", 100, 3_520_000, 3_520_000), pool("deep", 2_800_000, 1_567_000, 1_567_000), pool("mid", 800_000, 1_565_000, 1_565_000)], A)!;
  assert.equal(t.marketCap, 1_567_000);
  assert.equal(t.fdv, 1_567_000);
  // The deepest pool gives a market cap but no fully diluted figure: the middle one across the others stands in for it.
  const u = buildTokenInfo([pool("deep", 9, 5, undefined), pool("a", 2, undefined, 40), pool("b", 1, undefined, 60), pool("c", 1, undefined, 50)], A)!;
  assert.deepEqual([u.marketCap, u.fdv], [5, 50]);
  assert.equal(capOf(undefined, []), null);
  assert.equal(capOf(0, [0, undefined]), null);
  assert.equal(capOf(7, [1, 2]), 7);
});

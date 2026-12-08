import { getMarkets, type PerpMarket } from "./markets.ts";

/**
 * Jupiter Perps trades three markets against one pool: SOL, ETH and BTC, margined in USDC. Prices come from Jupiter's public price API. The demo account fills at that price
 * with Jupiter's opening fee; no funding rate is charged (Jupiter charges a borrow fee instead, which the demo leaves out).
 */
export const JUPITER_PRICE_URL = "https://lite-api.jup.ag/price/v3";

/** Jupiter's fee on opening or closing a position, as a fraction of its size (0.06%). */
export const JUPITER_FEE = 0.0006;

/**
 * The markets the demo lists, with the highest leverage Jupiter's own screen shows for each: SOL, ETH and BTC trade against the JLP pool, the rest are Jupiter's Beta markets.
 * Beta stock markets are not here: they are not tokens, so Jupiter's price API has no price for them.
 */
export const JUPITER_ASSETS = [
  { name: "SOL", symbol: "SOL", mint: "So11111111111111111111111111111111111111112", szDecimals: 3, maxLeverage: 250 },
  { name: "ETH", symbol: "ETH", mint: "7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs", szDecimals: 4, maxLeverage: 250 },
  { name: "BTC", symbol: "BTC", mint: "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh", szDecimals: 5, maxLeverage: 250 },
  { name: "ZEC", symbol: "ZEC", mint: "A7bdiYdS5GjqGFtxf17ppRHtDKPkkRqbKtR27dxvQXaS", szDecimals: 3, maxLeverage: 50 },
  { name: "NEAR", symbol: "NEAR", mint: "3ZLekZYq2qkZiSpnSvabjit34tUkjSwD1JFuW9as9wBG", szDecimals: 1, maxLeverage: 50 },
  { name: "BNB", symbol: "BNB", mint: "9gP2kCy3wA1ctvYWQk75guqXuHfrEomqydHLtcTCqiLa", szDecimals: 3, maxLeverage: 50 },
  { name: "HYPE", symbol: "HYPE", mint: "98sMhvDwXj1RQi5c5Mndm3vPe9cBqPrbLaufMXFNMh5g", szDecimals: 2, maxLeverage: 25 },
  { name: "JUP", symbol: "JUP", mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN", szDecimals: 0, maxLeverage: 20 },
] as const;

/** Jupiter's price answer as markets. A market without a usable price is left out. */
export function parseJupiterPrices(json: unknown): PerpMarket[] {
  const data = json as Record<string, { usdPrice?: unknown; priceChange24h?: unknown } | null> | null;
  if (!data || typeof data !== "object") return [];
  const out: PerpMarket[] = [];
  for (const a of JUPITER_ASSETS) {
    const px = Number(data[a.mint]?.usdPrice);
    if (!Number.isFinite(px) || px <= 0) continue;
    const change = Number(data[a.mint]?.priceChange24h);
    out.push({
      name: a.name,
      symbol: a.symbol,
      dex: "jupiter",
      szDecimals: a.szDecimals,
      maxLeverage: a.maxLeverage,
      markPx: px,
      oraclePx: px,
      midPx: px,
      buyPx: px,
      sellPx: px,
      fundingHourly: 0,
      prevDayPx: Number.isFinite(change) ? px / (1 + change / 100) : null,
      dayVolumeUsd: 0,
      openInterestUsd: 0,
      takerFee: JUPITER_FEE,
    });
  }
  return out;
}

/**
 * The markets outside Jupiter's pool (everything but SOL, ETH and BTC) are priced from a token on Solana that can trade rarely: Jupiter's price for it can stand still for
 * hours. Where Hyperliquid lists the same market, its live price is used for these instead. A market it doesn't list keeps Jupiter's price.
 */
export function withLivePrices(markets: PerpMarket[], live: PerpMarket[]): PerpMarket[] {
  const by = new Map(live.map((m) => [m.name, m]));
  return markets.map((m) => {
    const l = POOL.has(m.name) ? undefined : by.get(m.name);
    if (!l || !(l.markPx > 0)) return m;
    return { ...m, markPx: l.markPx, oraclePx: l.markPx, midPx: l.markPx, buyPx: l.markPx, sellPx: l.markPx, prevDayPx: l.prevDayPx ?? m.prevDayPx };
  });
}
const POOL = new Set(["SOL", "ETH", "BTC"]);

let cached: { at: number; markets: PerpMarket[] } | null = null;

/** Jupiter's markets, read at most once every few seconds. Throws when the price API can't be reached. */
export async function getJupiterMarkets(now = Date.now()): Promise<PerpMarket[]> {
  if (cached && now - cached.at < 4000) return cached.markets;
  const res = await fetch(`${JUPITER_PRICE_URL}?ids=${JUPITER_ASSETS.map((a) => a.mint).join(",")}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`Jupiter prices ${res.status}`);
  let markets = parseJupiterPrices(await res.json());
  if (markets.length === 0) throw new Error("Jupiter prices empty");
  try {
    markets = withLivePrices(markets, await getMarkets());
  } catch {
    /* Jupiter's own prices are used */
  }
  cached = { at: now, markets };
  return markets;
}

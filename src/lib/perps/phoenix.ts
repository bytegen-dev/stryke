import type { PerpMarket } from "./markets.ts";

/**
 * Phoenix's perps (Ellipsis Labs, on Solana): about a hundred markets across crypto, stocks and commodities, margined in USDC. The public API needs no key. Prices, open
 * interest, volume and funding come from `/v1/markets/stats/latest`; each market's leverage, size step and fee from `/v1/view/exchange/markets`.
 */
export const PHOENIX_API = "https://perp-api.phoenix.trade";

/** Phoenix's taker fee when a market doesn't say, as a fraction of a trade's value (0.035%). */
export const PHOENIX_FEE = 0.00035;

interface Stat {
  symbol?: unknown;
  mark_price?: unknown;
  oracle_price?: unknown;
  prev_day_mark_price?: unknown;
  open_interest?: unknown;
  day_volume_usd?: unknown;
  current_funding_rate?: unknown;
}
interface Config {
  symbol?: unknown;
  marketStatus?: unknown;
  baseLotsDecimals?: unknown;
  takerFee?: unknown;
  leverageTiers?: unknown;
  metadata?: { earningsDates?: unknown } | null;
  commodityMetadata?: { isCommodity?: unknown } | null;
}

const n = (v: unknown): number | null => {
  const x = typeof v === "number" ? v : typeof v === "string" ? Number(v) : NaN;
  return Number.isFinite(x) ? x : null;
};

/** The highest leverage across a market's tiers, whole and at least 1. */
const topLeverage = (tiers: unknown): number => {
  if (!Array.isArray(tiers)) return 1;
  const best = Math.max(0, ...tiers.map((t) => n((t as { maxLeverage?: unknown })?.maxLeverage) ?? 0));
  return Math.min(255, Math.max(1, Math.floor(best)));
};

/**
 * Phoenix's two answers as markets. Only active markets with a mark price are kept. Funding is hourly: Phoenix's `current_funding_rate`, which it gives as a percent (its `annualized_funding_rate` is that times 8,760), open interest is in coins so it is
 * priced at the mark. A market's name is its symbol, which is how the demo and the chain know it ("phx:SOL" on the chain, so it can't be mistaken for another provider's).
 */
export function parsePhoenix(stats: unknown, configs: unknown): PerpMarket[] {
  const rows = (stats as { markets?: unknown } | null)?.markets;
  if (!Array.isArray(rows) || !Array.isArray(configs)) return [];
  const cfg = new Map<string, Config>();
  for (const c of configs as Config[]) if (typeof c?.symbol === "string") cfg.set(c.symbol, c);
  const out: PerpMarket[] = [];
  for (const s of rows as Stat[]) {
    const symbol = typeof s?.symbol === "string" ? s.symbol : null;
    const c = symbol ? cfg.get(symbol) : undefined;
    const mark = n(s?.mark_price);
    if (!symbol || !c || c.marketStatus !== "active" || !mark || mark <= 0) continue;
    const oracle = n(s.oracle_price) ?? mark;
    const fee = n(c.takerFee);
    out.push({
      name: symbol,
      symbol,
      // Crypto is "phoenix"; a stock or a commodity is "phoenix:equity", so its chart and icon are not looked for among the coins.
      dex: c.commodityMetadata?.isCommodity === true || Array.isArray(c.metadata?.earningsDates) ? "phoenix:equity" : "phoenix",
      szDecimals: Math.min(8, Math.max(0, Math.floor(n(c.baseLotsDecimals) ?? 3))),
      maxLeverage: topLeverage(c.leverageTiers),
      markPx: mark,
      oraclePx: oracle,
      midPx: mark,
      buyPx: mark,
      sellPx: mark,
      fundingHourly: (n(s.current_funding_rate) ?? 0) / 100,
      prevDayPx: n(s.prev_day_mark_price),
      dayVolumeUsd: n(s.day_volume_usd) ?? 0,
      openInterestUsd: (n(s.open_interest) ?? 0) * mark,
      takerFee: fee !== null && fee > 0 && fee < 0.01 ? fee : PHOENIX_FEE,
    });
  }
  return out;
}

let cached: { at: number; markets: PerpMarket[] } | null = null;

/** Phoenix's markets, read at most once every few seconds. Throws when its API can't be reached. */
export async function getPhoenixMarkets(now = Date.now()): Promise<PerpMarket[]> {
  if (cached && now - cached.at < 4000) return cached.markets;
  const get = async (path: string) => {
    const res = await fetch(`${PHOENIX_API}${path}`, { cache: "no-store", signal: AbortSignal.timeout(8000) });
    if (!res.ok) throw new Error(`Phoenix ${path} ${res.status}`);
    return res.json();
  };
  const [stats, configs] = await Promise.all([get("/v1/markets/stats/latest"), get("/v1/view/exchange/markets")]);
  const markets = parsePhoenix(stats, configs);
  if (markets.length === 0) throw new Error("Phoenix markets empty");
  cached = { at: now, markets };
  return markets;
}

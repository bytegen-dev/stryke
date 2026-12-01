/** A token that is trending on Solana: what to show on a card, and a day of its price for the picture behind it. */
export interface TrendingToken {
  mint: string;
  symbol: string;
  priceUsd: number;
  /** Its market cap, or its fully diluted value where no market cap is given. Null when neither is known. */
  marketCap: number | null;
  /** Percent over 24 hours, or null. */
  change24h: number | null;
  /** What the price was 24 hours, 6 hours, 1 hour, 30, 15 and 5 minutes ago, and now, oldest first: worked out from the changes the data source gives. Empty when too few are known. */
  spark: number[];
}

/** The coins that are money here, not something to trade into: wrapped SOL and the dollar stablecoins. */
const SKIP = new Set([
  "So11111111111111111111111111111111111111112",
  "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
  "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB",
]);

/** Pools with less than this in them are noise: nobody could trade into them. */
export const MIN_TRENDING_LIQUIDITY_USD = 5_000;

const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : null;
};

/** GeckoTerminal's trending pools as tokens, in its order: one per token (its first pool), none of the money coins, none without real liquidity, at most `limit`. */
export function parseTrending(json: unknown, limit = 6): TrendingToken[] {
  const data = (json as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return [];
  const seen = new Set<string>();
  const out: TrendingToken[] = [];
  for (const item of data) {
    const a = (item as { attributes?: Record<string, unknown> })?.attributes;
    const id = (item as { relationships?: { base_token?: { data?: { id?: unknown } } } })?.relationships?.base_token?.data?.id;
    if (!a || typeof id !== "string" || !id.startsWith("solana_")) continue;
    const mint = id.slice("solana_".length);
    const price = num(a.base_token_price_usd);
    const pool = typeof a.address === "string" ? a.address : "";
    const name = typeof a.name === "string" ? a.name : "";
    const liquidity = num(a.reserve_in_usd) ?? 0;
    if (!pool || !name || price === null || price <= 0 || SKIP.has(mint) || seen.has(mint) || liquidity < MIN_TRENDING_LIQUIDITY_USD) continue;
    seen.add(mint);
    out.push({
      mint,
      symbol: name.split(" / ")[0].trim() || name,
      priceUsd: price,
      marketCap: num(a.market_cap_usd) ?? num(a.fdv_usd),
      change24h: num((a.price_change_percentage as { h24?: unknown } | undefined)?.h24),
      spark: sparkFromChanges(price, a.price_change_percentage as Record<string, unknown> | undefined),
    });
    if (out.length >= limit) break;
  }
  return out;
}

/** The periods the data source gives a price change for, longest first. */
const PERIODS = ["h24", "h6", "h1", "m30", "m15", "m5"] as const;

/**
 * Prices back through the last day, from today's price and its percent changes: a price that is up 50% over six hours was a third lower six hours ago. Oldest first, ending with
 * the price now. A period with no change given, or one that would mean a price of nothing, is skipped; with fewer than two there is no line to draw.
 */
export function sparkFromChanges(price: number, changes: Record<string, unknown> | undefined): number[] {
  const before: number[] = [];
  for (const period of PERIODS) {
    const change = num(changes?.[period]);
    if (change !== null && 1 + change / 100 > 0) before.push(price / (1 + change / 100));
  }
  return before.length >= 2 ? [...before, price] : [];
}

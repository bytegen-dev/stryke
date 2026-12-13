import type { Safety } from "../safety/safety.ts";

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
  /** The token's picture, when the data source has one. */
  logo?: string | null;
  /** Set by the server; a dangerous coin is left out before it gets here. */
  safety?: Safety;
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

/** The pictures GeckoTerminal sends alongside the pools (asked for with include=base_token), by token id. Its "missing" placeholder counts as none. */
function logosOf(json: unknown): Map<string, string> {
  const out = new Map<string, string>();
  const included = (json as { included?: unknown } | null)?.included;
  if (!Array.isArray(included)) return out;
  for (const t of included) {
    const id = (t as { id?: unknown })?.id;
    const url = (t as { attributes?: { image_url?: unknown } })?.attributes?.image_url;
    if (typeof id === "string" && typeof url === "string" && /^https:\/\//.test(url) && !url.includes("missing")) out.set(id, url);
  }
  return out;
}

/**
 * GeckoTerminal's trending pools on one network as tokens, in its order: one per token (its first pool), none of the money coins (`skip`), none without real liquidity, at most
 * `limit`. `network` is GeckoTerminal's name for the chain ("solana", "eth", "base"); addresses on EVM networks are compared without regard to case.
 */
export function parseTrending(json: unknown, limit = 6, network = "solana", skip: Set<string> = SKIP): TrendingToken[] {
  const data = (json as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return [];
  const logos = logosOf(json);
  const prefix = `${network}_`;
  const skipped = new Set([...skip].map((a) => a.toLowerCase()));
  const seen = new Set<string>();
  const out: TrendingToken[] = [];
  for (const item of data) {
    const a = (item as { attributes?: Record<string, unknown> })?.attributes;
    const id = (item as { relationships?: { base_token?: { data?: { id?: unknown } } } })?.relationships?.base_token?.data?.id;
    if (!a || typeof id !== "string" || !id.startsWith(prefix)) continue;
    const mint = id.slice(prefix.length);
    const price = num(a.base_token_price_usd);
    const pool = typeof a.address === "string" ? a.address : "";
    const name = typeof a.name === "string" ? a.name : "";
    const liquidity = num(a.reserve_in_usd) ?? 0;
    if (!pool || !name || price === null || price <= 0 || skipped.has(mint.toLowerCase()) || seen.has(mint.toLowerCase()) || liquidity < MIN_TRENDING_LIQUIDITY_USD) continue;
    seen.add(mint.toLowerCase());
    out.push({
      mint,
      symbol: name.split(" / ")[0].trim() || name,
      priceUsd: price,
      marketCap: num(a.market_cap_usd) ?? num(a.fdv_usd),
      change24h: num((a.price_change_percentage as { h24?: unknown } | undefined)?.h24),
      spark: sparkFromChanges(price, a.price_change_percentage as Record<string, unknown> | undefined),
      logo: logos.get(id) ?? null,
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

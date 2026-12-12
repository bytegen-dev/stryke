/** The premium or discount of a tokenized asset on Solana against the price of the thing it stands for. */

/** A pair from DexScreener's search, the fields used. */
export interface DexSearchPair {
  chainId?: string;
  dexId?: string;
  pairAddress?: string;
  url?: string;
  baseToken?: { address?: string; symbol?: string; name?: string };
  quoteToken?: { symbol?: string };
  priceUsd?: string;
  liquidity?: { usd?: number };
}

export interface TokenizedQuote {
  mint: string;
  symbol: string;
  name: string;
  priceUsd: number;
  liquidityUsd: number;
  pairUrl: string;
}

/** Pools under this much liquidity are not trusted for a price: one trade moves them. */
export const MIN_LIQUIDITY_USD = 25_000;

/**
 * The Solana token that stands for a stock, found among search results: the deepest pool whose token is the ticker with an "x" after it (TSLA gives TSLAx). The mint is taken from the result,
 * never guessed. Returns null when nothing matches or the best pool is under `minLiquidity`, since a thin pool's price says little.
 */
export function pickTokenized(pairs: DexSearchPair[], ticker: string, minLiquidity = MIN_LIQUIDITY_USD): TokenizedQuote | null {
  const want = `${ticker}X`.toUpperCase();
  let best: TokenizedQuote | null = null;
  for (const p of pairs) {
    if (p.chainId !== "solana") continue;
    const mint = p.baseToken?.address;
    const price = Number(p.priceUsd);
    const liq = p.liquidity?.usd ?? 0;
    if (!mint || (p.baseToken?.symbol ?? "").toUpperCase() !== want || !(price > 0) || !(liq >= minLiquidity)) continue;
    if (!best || liq > best.liquidityUsd) best = { mint, symbol: p.baseToken?.symbol ?? want, name: p.baseToken?.name ?? want, priceUsd: price, liquidityUsd: liq, pairUrl: p.url ?? "" };
  }
  return best;
}

/** The token's price against the reference, in percent: positive is a premium, negative a discount. Null when either price is not a price. */
export function premiumPct(tokenPrice: number, referencePrice: number): number | null {
  if (!(tokenPrice > 0) || !(referencePrice > 0) || !Number.isFinite(tokenPrice) || !Number.isFinite(referencePrice)) return null;
  return (tokenPrice / referencePrice - 1) * 100;
}

/** Whether the US stock market is open at a moment: weekdays 9:30 to 16:00 New York time. Holidays are not known, so a holiday reads as open. */
export function usMarketOpen(at: Date): boolean {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "numeric", minute: "numeric", hourCycle: "h23" }).formatToParts(at);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  if (get("weekday") === "Sat" || get("weekday") === "Sun") return false;
  const minutes = Number(get("hour")) * 60 + Number(get("minute"));
  return minutes >= 9 * 60 + 30 && minutes < 16 * 60;
}

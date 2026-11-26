import { BATCH_MAX } from "./batch.ts";
import { cachedJson } from "./fetch.ts";
import { buildTokenInfo, type DexPair } from "./info.ts";

/** A pool with less liquidity than this is not a price anyone could trade at (a dead token's last scrap), so its price is not used. */
export const MIN_QUOTE_LIQUIDITY_USD = 100;

/** Current dollar prices from DexScreener's pools: the deepest pool's price for each token that has a pool with real liquidity in it. A token without one is left out. */
export function quotesFromPairs(pairs: DexPair[] | null | undefined, mints: string[], minLiquidityUsd = MIN_QUOTE_LIQUIDITY_USD): Map<string, number> {
  const out = new Map<string, number>();
  for (const mint of mints) {
    const info = buildTokenInfo(pairs, mint);
    if (info && info.priceUsd !== null && info.liquidityUsd >= minLiquidityUsd) out.set(mint, info.priceUsd);
  }
  return out;
}

/**
 * The current price of many tokens at once: 30 to a request, a few requests side by side, each answer kept for 15 seconds. This is what a sync uses for what each position is
 * worth now, so it takes about a second whatever the number of positions; the slow candle sources are only asked about a token this does not know. A token with no pool is left out (it has no price). If every request fails
 * it throws, and the caller falls back to the slow sources.
 */
export async function fetchQuotes(mints: string[]): Promise<Map<string, number>> {
  const unique = [...new Set(mints)];
  const chunks: string[][] = [];
  for (let i = 0; i < unique.length; i += BATCH_MAX) chunks.push(unique.slice(i, i + BATCH_MAX));
  const out = new Map<string, number>();
  let failed = 0;
  const answers = await Promise.all(
    chunks.map(async (chunk) => {
      try {
        const pairs = await cachedJson<DexPair[] | { pairs?: DexPair[] | null }>(`https://api.dexscreener.com/tokens/v1/solana/${chunk.join(",")}`, 15_000);
        return quotesFromPairs(Array.isArray(pairs) ? pairs : pairs.pairs, chunk);
      } catch {
        failed++;
        return new Map<string, number>();
      }
    }),
  );
  // Nothing could be asked at all: say so, so the caller falls back to the slow sources. A token that simply has no pool is not a failure, it has no price.
  if (chunks.length > 0 && failed === chunks.length) throw new Error("DexScreener could not be reached");
  for (const m of answers) for (const [k, v] of m) out.set(k, v);
  return out;
}

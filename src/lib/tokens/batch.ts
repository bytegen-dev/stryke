import { buildTokenInfo, type DexPair } from "./info.ts";

/** What a table row needs to know about a token: its name, ticker, picture, price and market cap. */
export interface TokenBrief {
  name: string;
  symbol: string;
  logo: string | null;
  /** Other places the picture can be loaded from, tried in order if `logo` does not load. */
  altLogos?: string[];
  priceUsd: number | null;
  marketCap: number | null;
  /** Percent change over 24 hours, or null. */
  change24h: number | null;
  /** Dollars of liquidity across its pools. */
  liquidityUsd: number;
  /** The address of its deepest pool, where one is known. */
  pool: string | null;
}

/** The most addresses DexScreener answers for in one request. */
export const BATCH_MAX = 30;

/** Briefs for the tokens in one answer from DexScreener's list of pools. A token it has no Solana pool for is left out. */
export function buildBriefs(pairs: DexPair[] | null | undefined, mints: string[], chainId = "solana"): Record<string, TokenBrief> {
  const out: Record<string, TokenBrief> = {};
  for (const mint of mints) {
    const info = buildTokenInfo(pairs, mint, chainId);
    if (info) out[mint] = { name: info.name, symbol: info.symbol, logo: info.logo, priceUsd: info.priceUsd, marketCap: info.marketCap, change24h: info.change.h24, liquidityUsd: info.liquidityUsd, pool: info.topPool?.address ?? null };
  }
  return out;
}

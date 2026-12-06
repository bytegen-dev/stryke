"use client";

import { useMemo } from "react";
import { useTokenBriefs } from "@/components/useTokenBriefs";
import type { ChainId } from "@/lib/chain/chains.ts";
import type { TokenBrief } from "@/lib/tokens/batch.ts";
import type { TrendingToken } from "@/lib/tokens/trending.ts";

/** How often the prices of the trending tokens are read again while they are in view. */
const REFRESH_MS = 10_000;

/**
 * The trending tokens with the price, market cap and day's change the token page shows. The trending list comes from GeckoTerminal's pool for each token and is kept for a
 * few minutes, while a token page is built from DexScreener's deepest pool and read live, so the same token showed two different prices. This reads the token page's figures
 * for the same tokens (and again every few seconds) and puts them over the list's, keeping the list's own where there is none, so both places agree. The pictures and names
 * come along as `briefs`.
 */
export function useTrendingPrices(tokens: TrendingToken[], chain: ChainId): { tokens: TrendingToken[]; briefs: Record<string, TokenBrief> } {
  const mints = useMemo(() => tokens.map((t) => t.mint), [tokens]);
  const briefs = useTokenBriefs(mints, chain, REFRESH_MS);
  const live = useMemo(
    () =>
      tokens.map((t) => {
        const b = briefs[t.mint] ?? briefs[t.mint.toLowerCase()];
        if (!b || b.priceUsd === null || b.priceUsd <= 0) return t;
        return { ...t, priceUsd: b.priceUsd, marketCap: b.marketCap ?? t.marketCap, change24h: b.change24h ?? t.change24h };
      }),
    [tokens, briefs],
  );
  return { tokens: live, briefs };
}

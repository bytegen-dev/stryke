"use client";

import { useMemo } from "react";
import { useTokenBriefs } from "@/components/useTokenBriefs";
import type { ChainId } from "@/lib/chain/chains.ts";
import type { TokenBrief } from "@/lib/tokens/batch.ts";

/** How often the prices of what a demo account holds are read again, so its gains and losses follow the market. */
const REFRESH_MS = 10_000;

const of = (tokens: { mint: string; chain: ChainId }[], chain: ChainId) => [...new Set(tokens.filter((t) => t.chain === chain).map((t) => t.mint))];

/**
 * Names, pictures and prices for the tokens in a demo account, which may be on any of the chains a demo account trades (Solana, Ethereum, Base, BNB Chain, Arbitrum). One
 * record for all of them, by address: a Solana mint and an EVM address never look alike. `refreshMs` is how often prices are read again (0 for a list that only needs names and pictures).
 */
export function useDemoBriefs(tokens: { mint: string; chain: ChainId }[], refreshMs = REFRESH_MS): Record<string, TokenBrief> {
  const solana = useTokenBriefs(of(tokens, "solana"), "solana", refreshMs);
  const ethereum = useTokenBriefs(of(tokens, "ethereum"), "ethereum", refreshMs);
  const base = useTokenBriefs(of(tokens, "base"), "base", refreshMs);
  const bnb = useTokenBriefs(of(tokens, "bnb"), "bnb", refreshMs);
  const arbitrum = useTokenBriefs(of(tokens, "arbitrum"), "arbitrum", refreshMs);
  return useMemo(() => {
    const out: Record<string, TokenBrief> = { ...solana };
    // An EVM address may come back in another case than the account keeps it.
    for (const r of [ethereum, base, bnb, arbitrum]) for (const [k, v] of Object.entries(r)) out[k] = out[k.toLowerCase()] = v;
    return out;
  }, [solana, ethereum, base, bnb, arbitrum]);
}

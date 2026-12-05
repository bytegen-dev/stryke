"use client";

import { useMemo } from "react";
import { useTokenBriefs } from "@/components/useTokenBriefs";
import type { ChainId } from "@/lib/chain/chains.ts";
import type { TokenBrief } from "@/lib/tokens/batch.ts";

const of = (tokens: { mint: string; chain: ChainId }[], chain: ChainId) => [...new Set(tokens.filter((t) => t.chain === chain).map((t) => t.mint))];

/**
 * Names, pictures and prices for the tokens in a demo account, which may be on any of the chains a demo account trades (Solana, Ethereum, Base, BNB Chain, Arbitrum). One
 * record for all of them, by address: a Solana mint and an EVM address never look alike.
 */
export function useDemoBriefs(tokens: { mint: string; chain: ChainId }[]): Record<string, TokenBrief> {
  const solana = useTokenBriefs(of(tokens, "solana"));
  const ethereum = useTokenBriefs(of(tokens, "ethereum"), "ethereum");
  const base = useTokenBriefs(of(tokens, "base"), "base");
  const bnb = useTokenBriefs(of(tokens, "bnb"), "bnb");
  const arbitrum = useTokenBriefs(of(tokens, "arbitrum"), "arbitrum");
  return useMemo(() => {
    const out: Record<string, TokenBrief> = { ...solana };
    // An EVM address may come back in another case than the account keeps it.
    for (const r of [ethereum, base, bnb, arbitrum]) for (const [k, v] of Object.entries(r)) out[k] = out[k.toLowerCase()] = v;
    return out;
  }, [solana, ethereum, base, bnb, arbitrum]);
}

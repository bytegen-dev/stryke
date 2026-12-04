import type { ChainId } from "../chain/chains.ts";
import type { PositionView } from "../watch/types.ts";
import type { PaperBook } from "./book.ts";
import { LAMPORTS_PER_SOL } from "./program.ts";
import { rawToWhole } from "./trade.ts";

/** One buy that is still open in a paper account, as the program keeps it. */
export interface PaperLot {
  /** The token: a Solana mint (paper SOL), or an EVM token's address (pUSD, with `chain`). */
  mint: string;
  /** For a pUSD lot: the chain the token is on. */
  chain?: ChainId;
  /** What is left of it, in the token's smallest unit. */
  tokenAmount: bigint;
  /** What the rest of it cost, in lamports (or pUSD with nine decimals). */
  costLamports: bigint;
  /** Seconds since 1970. */
  openedAt: number;
  decimals: number;
}

/** A paper account as read from the chain. */
export interface PaperAccountView {
  /** Which of the wallet's two paper accounts this is. */
  book: PaperBook;
  address: string;
  balanceLamports: bigint;
  tradeCount: bigint;
  resetCount: number;
  lots: PaperLot[];
}

/** The lots of one token, as the open positions the rest of the app shows: whole tokens, what they cost and what they are worth now, in SOL (or in dollars, for pUSD). */
export function paperPositions<U extends "SOL" | "USD" = "SOL">(lots: PaperLot[], priceSolOf: (mint: string) => number | null, unit: U = "SOL" as U): (PositionView & { unit: U })[] {
  const byMint = new Map<string, PaperLot[]>();
  for (const lot of lots) byMint.set(lot.mint, [...(byMint.get(lot.mint) ?? []), lot]);
  return [...byMint].map(([mint, group]) => {
    const tokens = group.reduce((n, l) => n + rawToWhole(l.tokenAmount, l.decimals), 0);
    const cost = Number(group.reduce((n, l) => n + l.costLamports, 0n)) / LAMPORTS_PER_SOL;
    const price = priceSolOf(mint);
    const value = price === null ? null : tokens * price;
    return {
      mint,
      tokens,
      cost,
      openedAt: Math.min(...group.map((l) => l.openedAt)),
      free: false,
      value,
      gainPct: value !== null && cost > 0 ? ((value - cost) / cost) * 100 : null,
      unit,
    };
  });
}

/** A token's price in SOL from its dollar price and SOL's, or null when either is not known. */
export function priceInSol(tokenUsd: number | null | undefined, solUsd: number | null | undefined): number | null {
  return tokenUsd && solUsd && tokenUsd > 0 && solUsd > 0 ? tokenUsd / solUsd : null;
}

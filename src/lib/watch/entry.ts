import type { TokenBrief } from "../tokens/batch.ts";

/** What one token cost per token, in dollars: SOL spent over tokens bought, at the SOL price. Null when nothing was paid (received free), or the price is not known. */
export function entryPriceUsd(costSol: number, tokens: number, solUsd: number | null | undefined): number | null {
  if (!(costSol > 0) || !(tokens > 0) || !solUsd || !(solUsd > 0)) return null;
  return (costSol / tokens) * solUsd;
}

/**
 * The market cap a token had at a given price, worked out from today's: its supply is today's market cap over today's price, and a price times the supply is
 * the cap at that price. Null when today's cap or price is not known.
 */
export function marketCapAt(priceUsd: number | null, brief: Pick<TokenBrief, "priceUsd" | "marketCap"> | undefined): number | null {
  if (priceUsd === null || !brief || !brief.marketCap || !brief.priceUsd || !(brief.priceUsd > 0)) return null;
  return priceUsd * (brief.marketCap / brief.priceUsd);
}

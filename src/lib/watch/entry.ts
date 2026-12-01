import type { TokenBrief } from "../tokens/batch.ts";

/** What one token cost per token, in dollars: the chain's money spent over tokens bought, at that money's price. Null when nothing was paid (received free), or the price is not known. */
export function entryPriceUsd(costNative: number, tokens: number, nativeUsd: number | null | undefined): number | null {
  if (!(costNative > 0) || !(tokens > 0) || !nativeUsd || !(nativeUsd > 0)) return null;
  return (costNative / tokens) * nativeUsd;
}

/**
 * The market cap a token had at a given price, worked out from today's: its supply is today's market cap over today's price, and a price times the supply is
 * the cap at that price. Null when today's cap or price is not known.
 */
export function marketCapAt(priceUsd: number | null, brief: Pick<TokenBrief, "priceUsd" | "marketCap"> | undefined): number | null {
  if (priceUsd === null || !brief || !brief.marketCap || !brief.priceUsd || !(brief.priceUsd > 0)) return null;
  return priceUsd * (brief.marketCap / brief.priceUsd);
}

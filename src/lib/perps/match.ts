import type { PerpMarket } from "./markets.ts";

/**
 * The Hyperliquid perps market for a token, or null. Matched by ticker on Hyperliquid's own list (not the stock exchange built on it), and only when the token's price agrees with
 * the market's mark price: another token that borrows a famous ticker trades far from it, so it gets no link. Hyperliquid's "k" markets (kPEPE) are priced per thousand coins.
 */
export function matchPerpMarket(markets: readonly PerpMarket[] | null | undefined, symbol: string, priceUsd: number | null | undefined): PerpMarket | null {
  if (!markets || !symbol || !priceUsd || priceUsd <= 0) return null;
  const want = symbol.trim().toUpperCase();
  for (const m of markets) {
    if (m.dex !== "") continue;
    const scaled = /^k[A-Z0-9]/.test(m.symbol);
    const ticker = (scaled ? m.symbol.slice(1) : m.symbol).toUpperCase();
    if (ticker !== want) continue;
    const ratio = (priceUsd * (scaled ? 1000 : 1)) / m.markPx;
    if (ratio >= 0.8 && ratio <= 1.25) return m;
  }
  return null;
}

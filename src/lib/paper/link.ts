/** The paper trading page of a token, with the dialog to open there when the person has set up: `/paper/token/<address>?trade=buy`, and `chain=base` for a token not on Solana. */
export function paperTokenHref(mint: string, trade?: "buy" | "sell", chain: string = "solana"): string {
  const q = new URLSearchParams();
  if (chain !== "solana") q.set("chain", chain);
  if (trade) q.set("trade", trade);
  const s = q.toString();
  return `/paper/token/${mint}${s ? `?${s}` : ""}`;
}

/** Which dialog an address asks to open on arrival, or null. Anyone can write an address, so anything but the two sides is nothing. */
export function readTrade(search: string): "buy" | "sell" | null {
  const v = new URLSearchParams(search).get("trade");
  return v === "buy" || v === "sell" ? v : null;
}

/** The paper trading page of a perps market, by its Hyperliquid name: `/paper/perp/BTC`, `/paper/perp/xyz%3ATSLA`. */
export const paperPerpHref = (market: string): string => `/paper/perp/${encodeURIComponent(market)}`;

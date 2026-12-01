import { isMint } from "../tokens/search.ts";

/** A token to start a paper buy with, as the address of the paper trading screen carries it. */
export interface BuyLink {
  mint: string;
  symbol: string;
  name: string;
}

const clean = (v: string | null, max: number) => (v ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

/** The address of the paper trading screen with the Buy dialog to open for a token: `/paper?buy=<address>&symbol=…&name=…`. */
export function paperBuyHref(t: BuyLink): string {
  const q = new URLSearchParams({ buy: t.mint, symbol: clean(t.symbol, 24), name: clean(t.name, 60) });
  return `/paper?${q.toString()}`;
}

/**
 * The token a paper trading address asks to start a buy with, or null. Anyone can write such an address, so only a real token address is taken, and the name and ticker (shown in
 * the dialog and nowhere else) are cut short and made one clean line.
 */
export function readBuyLink(search: string): BuyLink | null {
  const params = new URLSearchParams(search);
  const mint = (params.get("buy") ?? "").trim();
  if (!isMint(mint)) return null;
  const symbol = clean(params.get("symbol"), 24);
  const name = clean(params.get("name"), 60) || symbol;
  return { mint, symbol: symbol || name, name };
}

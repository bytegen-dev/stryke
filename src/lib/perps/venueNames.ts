/**
 * One demo account trades every provider's markets, so its positions are told apart by the market's name: Hyperliquid's keep their own ("BTC", "xyz:TSLA"), Jupiter's start
 * with "jup:" and Phoenix's with "phx:". The name is what the price signer signs and what the chain stores, so each position shows where its price came from.
 */
export const VENUE_PREFIX = { jupiter: "jup:", phoenix: "phx:" } as const;
export type Venue = "hyperliquid" | "jupiter" | "phoenix";

/** Which provider a market name belongs to. */
export const venueOf = (name: string): Venue => (name.startsWith(VENUE_PREFIX.jupiter) ? "jupiter" : name.startsWith(VENUE_PREFIX.phoenix) ? "phoenix" : "hyperliquid");

/** The name a market goes by on the chain: the provider's own name with its prefix (none for Hyperliquid). */
export const chainName = (venue: Venue, name: string): string => (venue === "hyperliquid" ? name : `${VENUE_PREFIX[venue]}${name}`);

/** A market name without its provider's prefix: what the provider itself calls it. */
export const bareName = (name: string): string => name.replace(/^(jup|phx):/, "");

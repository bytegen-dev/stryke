import { getJupiterMarkets } from "./jupiter.ts";
import { byName, getMarkets, type PerpMarket } from "./markets.ts";
import { getPhoenixMarkets } from "./phoenix.ts";

import { chainName, type Venue } from "./venueNames.ts";

export { VENUE_PREFIX, chainName, venueOf, type Venue } from "./venueNames.ts";

/** A provider's markets under their chain names. */
export const prefixed = (venue: Venue, markets: PerpMarket[]): PerpMarket[] => (venue === "hyperliquid" ? markets : markets.map((m) => ({ ...m, name: chainName(venue, m.name) })));

/** Every provider's markets, by chain name; a provider that can't be reached is left out rather than failing the rest. Throws only when Hyperliquid and all others fail. */
export async function getVenueMarkets(): Promise<{ all: Map<string, PerpMarket>; by: Record<Venue, PerpMarket[]> }> {
  const [hl, jup, phx] = await Promise.allSettled([getMarkets(), getJupiterMarkets(), getPhoenixMarkets()]);
  const by: Record<Venue, PerpMarket[]> = {
    hyperliquid: hl.status === "fulfilled" ? hl.value : [],
    jupiter: jup.status === "fulfilled" ? prefixed("jupiter", jup.value) : [],
    phoenix: phx.status === "fulfilled" ? prefixed("phoenix", phx.value) : [],
  };
  if (!by.hyperliquid.length && !by.jupiter.length && !by.phoenix.length) throw new Error("No provider's markets can be read");
  return { all: byName([...by.hyperliquid, ...by.jupiter, ...by.phoenix]), by };
}

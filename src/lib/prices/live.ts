import { birdeyeProvider, firstOf, geckoProvider, pythProvider, sharedPrices } from "./prices.ts";
import { savedPrices, sqlPriceStore } from "./priceStore.ts";

/**
 * The price history lookup every feature shares: Birdeye first and GeckoTerminal after it (and Pyth for SOL when it has a key), kept in memory for a few
 * minutes and, with a database, saved per coin so the free-tier limits are spent once per coin and not once per instance or per person.
 *
 *   BIRDEYE_API_KEY  optional. Without it GeckoTerminal alone prices everything (slower, tighter limits).
 *   PYTH_API_KEY     optional. Pyth answers for SOL only.
 *   DATABASE_URL     optional. With it, priced coins are saved for everyone.
 */

let lastLimitLog = 0;
function noteLimit(provider: string): void {
  // One line a minute at most, so a long run hitting the same limit for every coin does not flood the logs.
  const at = Date.now();
  if (at - lastLimitLog > 60_000) {
    lastLimitLog = at;
    console.warn(`prices: ${provider} is out of room (rate or quota limit); the next source is used`);
  }
}

let lookup: ReturnType<typeof sharedPrices> | undefined;

export function getPriceLookup(): ReturnType<typeof sharedPrices> {
  if (lookup) return lookup;
  const birdeyeKey = process.env.BIRDEYE_API_KEY;
  const pythKey = process.env.PYTH_API_KEY;
  const fetched = firstOf([...(pythKey ? [{ name: "pyth", get: pythProvider(pythKey) }] : []), ...(birdeyeKey ? [{ name: "birdeye", get: birdeyeProvider(birdeyeKey) }] : []), { name: "geckoterminal", get: geckoProvider() }], noteLimit);
  const store = sqlPriceStore();
  return (lookup = sharedPrices(store ? savedPrices(fetched, store) : fetched));
}

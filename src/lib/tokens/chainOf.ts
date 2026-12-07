import { CHAINS, type ChainId } from "../chain/chains.ts";
import { isDemoChain } from "../paper/book.ts";
import { cachedJson } from "./fetch.ts";
import { parseSearch, type DexSearchPair } from "./search.ts";

/** The chain an 0x address trades on, for one that did not say (an alert, a pasted address): the chain where it has the most liquidity. Null when none is found. Never throws. */
export async function chainOfAddress(address: string): Promise<ChainId | null> {
  try {
    const chains = (Object.keys(CHAINS) as ChainId[]).filter(isDemoChain);
    const d = await cachedJson<{ pairs?: DexSearchPair[] | null }>(`https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(address)}`, 60_000);
    return parseSearch(d.pairs, address, chains)[0]?.chain ?? null;
  } catch {
    return null;
  }
}

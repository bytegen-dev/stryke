import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { TokenPanel } from "@/components/TokenPanel";
import { isChainId } from "@/lib/chain/chains.ts";
import { isDemoChain } from "@/lib/paper/book.ts";
import { CHAINS, type ChainId } from "@/lib/chain/chains.ts";
import { cachedJson } from "@/lib/tokens/fetch.ts";
import { isEvm, parseSearch, type DexSearchPair } from "@/lib/tokens/search.ts";
import { tokenHref } from "@/lib/tokens/href.ts";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("pages"))("token") };
}

/** The chain an 0x address trades on, for a link that did not say (an alert, an old bookmark): the chain where it has the most liquidity. Null when that cannot be found. */
async function chainOfAddress(address: string): Promise<ChainId | null> {
  try {
    const chains = (Object.keys(CHAINS) as ChainId[]).filter(isDemoChain);
    const d = await cachedJson<{ pairs?: DexSearchPair[] | null }>(`https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(address)}`, 60_000);
    return parseSearch(d.pairs, address, chains)[0]?.chain ?? null;
  } catch {
    return null;
  }
}

export default async function TokenPage({ params, searchParams }: { params: Promise<{ mint: string }>; searchParams: Promise<{ chain?: string }> }) {
  const { mint } = await params;
  const { chain } = await searchParams;
  // A token on another chain than Solana says which: /token/<address>?chain=base. An 0x address that does not is looked up, since it cannot be a Solana token.
  if (!isChainId(chain) && isEvm(mint)) {
    const found = await chainOfAddress(mint);
    if (found) redirect(tokenHref(mint, found));
  }
  return <TokenPanel mint={mint} chain={isChainId(chain) ? chain : "solana"} />;
}

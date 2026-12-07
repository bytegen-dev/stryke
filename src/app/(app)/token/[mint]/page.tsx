import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { TokenPanel } from "@/components/TokenPanel";
import { isChainId } from "@/lib/chain/chains.ts";
import { chainOfAddress } from "@/lib/tokens/chainOf.ts";
import { isEvm } from "@/lib/tokens/search.ts";
import { tokenHref } from "@/lib/tokens/href.ts";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("pages"))("token") };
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

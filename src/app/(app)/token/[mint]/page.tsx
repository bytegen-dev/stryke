import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { TokenPanel } from "@/components/TokenPanel";
import { isChainId } from "@/lib/chain/chains.ts";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("pages"))("token") };
}

export default async function TokenPage({ params, searchParams }: { params: Promise<{ mint: string }>; searchParams: Promise<{ chain?: string }> }) {
  const { mint } = await params;
  const { chain } = await searchParams;
  // A token on another chain than Solana says which: /token/<address>?chain=base.
  return <TokenPanel mint={mint} chain={isChainId(chain) ? chain : "solana"} />;
}

import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { TokenPanel } from "@/components/TokenPanel";
import { isChainId } from "@/lib/chain/chains.ts";
import { isDemoChain } from "@/lib/paper/book.ts";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("pages"))("demoToken") };
}

export default async function PaperTokenPage({ params, searchParams }: { params: Promise<{ mint: string }>; searchParams: Promise<{ chain?: string }> }) {
  const { mint } = await params;
  const { chain } = await searchParams;
  // A token on another chain is named by it: /demo/token/<address>?chain=base.
  return <TokenPanel mint={mint} paper chain={isChainId(chain) && isDemoChain(chain) ? chain : "solana"} />;
}

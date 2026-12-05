import type { Metadata } from "next";
import { TokenPanel } from "@/components/TokenPanel";
import { isChainId } from "@/lib/chain/chains.ts";
import { isDemoChain } from "@/lib/paper/book.ts";

export const metadata: Metadata = { title: "Demo trade a token" };

export default async function PaperTokenPage({ params, searchParams }: { params: Promise<{ mint: string }>; searchParams: Promise<{ chain?: string }> }) {
  const { mint } = await params;
  const { chain } = await searchParams;
  // A token on another chain is named by it: /demo/token/<address>?chain=base.
  return <TokenPanel mint={mint} paper chain={isChainId(chain) && isDemoChain(chain) ? chain : "solana"} />;
}

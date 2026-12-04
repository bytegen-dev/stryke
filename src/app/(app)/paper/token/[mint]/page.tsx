import type { Metadata } from "next";
import { TokenPanel } from "@/components/TokenPanel";
import { isChainId } from "@/lib/chain/chains.ts";
import { isUsdChain } from "@/lib/paper/book.ts";

export const metadata: Metadata = { title: "Paper trade a token" };

export default async function PaperTokenPage({ params, searchParams }: { params: Promise<{ mint: string }>; searchParams: Promise<{ chain?: string }> }) {
  const { mint } = await params;
  const { chain } = await searchParams;
  // A token on an EVM chain is paper traded in pUSD: /paper/token/<address>?chain=base.
  return <TokenPanel mint={mint} paper chain={isChainId(chain) && isUsdChain(chain) ? chain : "solana"} />;
}

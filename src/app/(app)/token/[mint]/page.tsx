import type { Metadata } from "next";
import { TokenPanel } from "@/components/TokenPanel";
import { isChainId } from "@/lib/chain/chains.ts";

export const metadata: Metadata = { title: "Token" };

export default async function TokenPage({ params, searchParams }: { params: Promise<{ mint: string }>; searchParams: Promise<{ chain?: string }> }) {
  const { mint } = await params;
  const { chain } = await searchParams;
  // A token on another chain than Solana says which: /token/<address>?chain=base.
  return <TokenPanel mint={mint} chain={isChainId(chain) ? chain : "solana"} />;
}

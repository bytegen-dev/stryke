import type { Metadata } from "next";
import { TokenPanel } from "@/components/TokenPanel";

export const metadata: Metadata = { title: "Paper trade a token" };

export default async function PaperTokenPage({ params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  return <TokenPanel mint={mint} paper />;
}

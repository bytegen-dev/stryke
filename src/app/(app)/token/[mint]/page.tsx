import type { Metadata } from "next";
import { TokenPanel } from "@/components/TokenPanel";

export const metadata: Metadata = { title: "Token" };

export default async function TokenPage({ params }: { params: Promise<{ mint: string }> }) {
  const { mint } = await params;
  return <TokenPanel mint={mint} />;
}

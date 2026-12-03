import type { Metadata } from "next";
import { PerpMarketPanel } from "@/components/perps/PerpMarketPanel";

export const metadata: Metadata = { title: "Paper trade a perps market" };

export default async function PaperPerpPage({ params }: { params: Promise<{ market: string }> }) {
  const { market } = await params;
  return <PerpMarketPanel market={decodeURIComponent(market)} />;
}

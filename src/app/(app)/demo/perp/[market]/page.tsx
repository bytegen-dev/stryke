import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PerpMarketPanel } from "@/components/perps/PerpMarketPanel";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("pages"))("demoPerp") };
}

export default async function PaperPerpPage({ params }: { params: Promise<{ market: string }> }) {
  const { market } = await params;
  return <PerpMarketPanel market={decodeURIComponent(market)} />;
}

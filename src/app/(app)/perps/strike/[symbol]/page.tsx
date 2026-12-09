import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { StrikeMarket } from "@/components/perps/StrikeMarket";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("pages"))("demoPerp") };
}

export default async function StrikeMarketPage({ params }: { params: Promise<{ symbol: string }> }) {
  const { symbol } = await params;
  return <StrikeMarket symbol={decodeURIComponent(symbol)} net="mainnet" />;
}

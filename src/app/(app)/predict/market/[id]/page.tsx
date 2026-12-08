import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { LiveMarketScreen } from "@/components/predict/LiveMarketScreen";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav"))("predict") };
}

export default async function LiveMarketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <LiveMarketScreen id={decodeURIComponent(id)} />;
}

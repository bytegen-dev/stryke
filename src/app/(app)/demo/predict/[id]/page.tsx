import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { MarketScreen } from "@/components/predict/MarketScreen";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav"))("predict") };
}

export default async function MarketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <MarketScreen id={id} />;
}

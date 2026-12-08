import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { MarketScreen } from "@/components/predict/MarketScreen";
import { marketById } from "@/lib/predict/markets.ts";

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params;
  return { title: marketById(id)?.question ?? (await getTranslations("nav"))("predict") };
}

export default async function MarketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <MarketScreen id={id} />;
}

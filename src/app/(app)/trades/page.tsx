import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { GuidedHeader } from "@/components/shell/SectionGuide";
import { TradesPanel } from "@/components/TradesPanel";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav"))("trades"), description: (await getTranslations("pages"))("tradesIntro") };
}

export default async function TradesPage() {
  const nav = await getTranslations("nav");
  const t = await getTranslations("pages");
  return (
    <div className="flex flex-col gap-8">
      <GuidedHeader guide="trades" title={nav("trades")}>{t("tradesIntro")}</GuidedHeader>
      <TradesPanel />
    </div>
  );
}

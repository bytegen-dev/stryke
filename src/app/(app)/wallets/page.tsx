import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/PageHeader";
import { WatchPanel } from "@/components/WatchPanel";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav"))("wallets"), description: (await getTranslations("pages"))("walletsIntro") };
}

export default async function WatchPage() {
  const nav = await getTranslations("nav");
  const t = await getTranslations("pages");
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={nav("wallets")}>{t("walletsIntro")}</PageHeader>
      <WatchPanel />
    </div>
  );
}

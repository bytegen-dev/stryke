import type { Metadata } from "next";
import Link from "next/link";
import { Info } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { GuidedHeader } from "@/components/shell/SectionGuide";
import { WatchPanel } from "@/components/WatchPanel";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav"))("wallets"), description: (await getTranslations("pages"))("walletsIntro") };
}

export default async function WatchPage() {
  const nav = await getTranslations("nav");
  const t = await getTranslations("pages");
  return (
    <div className="flex flex-col gap-8">
      <GuidedHeader guide="wallets" title={nav("wallets")}>{t("walletsIntro")}</GuidedHeader>
      <WatchPanel />
      <div className="flex flex-col gap-3 border-t border-border pt-5 text-sm text-muted-foreground">
        <p className="flex items-start gap-2 text-pretty"><Info className="mt-0.5 size-4 shrink-0" aria-hidden />{t("walletsDefaultNote")}</p>
        <Link href="/account" className="w-fit font-bold text-foreground underline underline-offset-4 hover:text-primary">{t("walletsManage")}</Link>
      </div>
    </div>
  );
}

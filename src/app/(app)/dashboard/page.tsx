import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { OverviewPanel } from "@/components/OverviewPanel";
import { PageHeader } from "@/components/shell/PageHeader";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav"))("overview"), description: (await getTranslations("pages"))("overviewIntro") };
}

export default async function DashboardPage() {
  const nav = await getTranslations("nav");
  const t = await getTranslations("pages");
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={nav("overview")}>{t("overviewIntro")}</PageHeader>
      <OverviewPanel />
    </div>
  );
}

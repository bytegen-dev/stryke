import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AlertsPanel } from "@/components/AlertsPanel";
import { GuidedHeader } from "@/components/shell/SectionGuide";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav"))("alerts"), description: (await getTranslations("pages"))("alertsIntro") };
}

export default async function AlertsPage() {
  const nav = await getTranslations("nav");
  const t = await getTranslations("pages");
  return (
    <div className="flex flex-col gap-8">
      <GuidedHeader guide="alerts" title={nav("alerts")}>{t("alertsIntro")}</GuidedHeader>
      <AlertsPanel />
    </div>
  );
}

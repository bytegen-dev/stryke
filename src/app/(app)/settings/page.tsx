import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shell/PageHeader";
import { SettingsPanel } from "@/components/SettingsPanel";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav"))("settings") };
}

export default async function SettingsPage() {
  const t = await getTranslations("settings");
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={(await getTranslations("nav"))("settings")}>{t("intro")}</PageHeader>
      <SettingsPanel />
    </div>
  );
}

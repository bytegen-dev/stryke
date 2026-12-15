import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AutopilotPanel } from "@/components/AutopilotPanel";
import { PageHeader } from "@/components/shell/PageHeader";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav"))("autopilot"), description: (await getTranslations("pages"))("autopilotIntro") };
}

export default async function AutopilotPage() {
  const nav = await getTranslations("nav");
  const t = await getTranslations("pages");
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={nav("autopilot")}>{t("autopilotIntro")}</PageHeader>
      <AutopilotPanel />
    </div>
  );
}

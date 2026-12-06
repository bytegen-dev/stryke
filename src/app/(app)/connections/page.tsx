import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ConnectionsPanel } from "@/components/ConnectionsPanel";
import { PageHeader } from "@/components/shell/PageHeader";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav"))("connections"), description: (await getTranslations("pages"))("connectionsIntro") };
}

export default async function ConnectionsPage() {
  const nav = await getTranslations("nav");
  const t = await getTranslations("pages");
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={nav("connections")}>{t("connectionsIntro")}</PageHeader>
      <ConnectionsPanel />
    </div>
  );
}

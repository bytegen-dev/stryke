import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { JournalPanel } from "@/components/JournalPanel";
import { PageHeader } from "@/components/shell/PageHeader";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav"))("journal"), description: (await getTranslations("pages"))("journalIntro") };
}

export default async function JournalPage() {
  const nav = await getTranslations("nav");
  const t = await getTranslations("pages");
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={nav("journal")}>{t("journalIntro")}</PageHeader>
      <JournalPanel />
    </div>
  );
}

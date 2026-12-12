import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { CallScorecard } from "@/components/CallScorecard";
import { GuidedHeader } from "@/components/shell/SectionGuide";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav"))("calls"), description: (await getTranslations("pages"))("callsIntro") };
}

export default async function CallsPage() {
  const nav = await getTranslations("nav");
  const t = await getTranslations("pages");
  return (
    <div className="flex flex-col gap-8">
      <GuidedHeader guide="calls" title={nav("calls")}>{t("callsIntro")}</GuidedHeader>
      <CallScorecard />
    </div>
  );
}

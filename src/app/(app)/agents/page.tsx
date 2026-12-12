import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AgentPanel } from "@/components/AgentPanel";
import { SwipingTitle } from "@/components/kit/SwipingTitle";
import { GuidedHeader } from "@/components/shell/SectionGuide";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav"))("agents"), description: (await getTranslations("pages"))("agentsIntro") };
}

export default async function AgentPage() {
  const nav = await getTranslations("nav");
  const t = await getTranslations("pages");
  return (
    <div className="flex flex-col gap-8">
      <GuidedHeader guide="agents" title={<SwipingTitle first={nav("agents")} second={"CoTraders\u2122"} />}>{t("agentsIntro")}</GuidedHeader>
      <AgentPanel />
    </div>
  );
}

import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AgentPage } from "@/components/AgentPage";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav"))("agents"), description: (await getTranslations("pages"))("agentsIntro") };
}

/** One CoTrader's own page: who it is, its wallet and what it has suggested. */
export default async function OneAgentPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AgentPage key={id} id={id} />;
}

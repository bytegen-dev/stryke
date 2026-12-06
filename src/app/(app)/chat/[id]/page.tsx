import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AgentChatWindow } from "@/components/AgentChatWindow";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("pages"))("chat"), description: (await getTranslations("pages"))("chatIntro").replace("\n", " ") };
}

/** A CoTrader's chat on a page of its own, for the window the panel's expand button opens. */
export default async function ChatWindowPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AgentChatWindow key={id} id={id} />;
}

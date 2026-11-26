import type { Metadata } from "next";
import { AgentChatWindow } from "@/components/AgentChatWindow";

export const metadata: Metadata = { title: "Chat", description: "Chat with your CoTrader." };

/** A CoTrader's chat on a page of its own, for the window the panel's expand button opens. */
export default async function ChatWindowPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <AgentChatWindow key={id} id={id} />;
}

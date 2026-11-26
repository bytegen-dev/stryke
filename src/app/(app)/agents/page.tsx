import type { Metadata } from "next";
import { AgentPanel } from "@/components/AgentPanel";
import { SwipingTitle } from "@/components/kit/SwipingTitle";
import { PageHeader } from "@/components/shell/PageHeader";

export const metadata: Metadata = { title: "Agents", description: "Create your CoTrader, name it, choose how it speaks, and ask it about your wallets." };

export default function AgentPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={<SwipingTitle first="Agents" second={"CoTraders\u2122"} />}>Create your CoTrader, name it, choose how it speaks, and ask it about your wallets.</PageHeader>
      <AgentPanel />
    </div>
  );
}

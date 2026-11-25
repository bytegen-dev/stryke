import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/PageHeader";
import { WatchPanel } from "@/components/WatchPanel";

export const metadata: Metadata = { title: "Watch", description: "Add a wallet: the CoTrader follows your positions and tells you when your own rules are met." };

export default function WatchPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Watch">Add the wallet you trade with, or one you wish to track. The CoTrader notices when it buys a coin, follows each position against your own rules, and tells you when one is met. It only tells you; you stay in charge.</PageHeader>
      <WatchPanel />
    </div>
  );
}

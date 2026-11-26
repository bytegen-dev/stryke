import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/PageHeader";
import { WatchPanel } from "@/components/WatchPanel";

export const metadata: Metadata = { title: "Watch", description: "Add a wallet: the CoTrader follows your positions and tells you when your own rules are met." };

export default function WatchPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Watch">The wallets you trade with or wish to track, and your rules for each.</PageHeader>
      <WatchPanel />
    </div>
  );
}

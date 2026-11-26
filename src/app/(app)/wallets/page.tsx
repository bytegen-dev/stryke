import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/PageHeader";
import { WatchPanel } from "@/components/WatchPanel";

export const metadata: Metadata = { title: "Wallets", description: "Add the wallets you trade with or wish to track, and set your own rules for each." };

export default function WatchPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Wallets">The wallets you trade with or wish to track, and your rules for each.</PageHeader>
      <WatchPanel />
    </div>
  );
}

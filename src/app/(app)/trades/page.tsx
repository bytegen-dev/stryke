import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/PageHeader";
import { TradesPanel } from "@/components/TradesPanel";

export const metadata: Metadata = { title: "Trades", description: "What your watched wallets hold now, and every buy and sell they have made." };

export default function TradesPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Trades">What your wallets hold now, and every buy and sell they have made.</PageHeader>
      <TradesPanel />
    </div>
  );
}

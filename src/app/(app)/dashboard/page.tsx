import type { Metadata } from "next";
import { OverviewPanel } from "@/components/OverviewPanel";
import { PageHeader } from "@/components/shell/PageHeader";

export const metadata: Metadata = { title: "Overview" };

export default function DashboardPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Overview">Your portfolio, positions, alerts and CoTraders in one place.</PageHeader>
      <OverviewPanel />
    </div>
  );
}

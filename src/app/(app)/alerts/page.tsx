import type { Metadata } from "next";
import { AlertsPanel } from "@/components/AlertsPanel";
import { PageHeader } from "@/components/shell/PageHeader";

export const metadata: Metadata = { title: "Alerts", description: "Everything the co-trader has told you: a position opened, a rule met." };

export default function AlertsPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Alerts">Each time one of your rules is met, or a watched wallet opens a new position, it lands here once. Turn on notifications to get them when the app is closed.</PageHeader>
      <AlertsPanel />
    </div>
  );
}

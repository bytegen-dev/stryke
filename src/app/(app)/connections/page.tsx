import type { Metadata } from "next";
import { ConnectionsPanel } from "@/components/ConnectionsPanel";
import { PageHeader } from "@/components/shell/PageHeader";

export const metadata: Metadata = { title: "Connections" };

export default function ConnectionsPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Connections">Agents and services your co-trader will work with, and keys and webhooks for your own tools. None of these are ready yet.</PageHeader>
      <ConnectionsPanel />
    </div>
  );
}

import type { Metadata } from "next";
import { PageHeader } from "@/components/shell/PageHeader";
import { SettingsPanel } from "@/components/SettingsPanel";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Settings">How the app looks and how amounts are shown. These are saved in this browser.</PageHeader>
      <SettingsPanel />
    </div>
  );
}

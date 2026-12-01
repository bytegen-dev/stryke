import type { Metadata } from "next";
import { AccountPanel } from "@/components/AccountPanel";
import { PageHeader } from "@/components/shell/PageHeader";

export const metadata: Metadata = { title: "Account" };

export default function AccountPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Account" />
      <AccountPanel />
    </div>
  );
}

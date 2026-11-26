import type { Metadata } from "next";
import { CallScorecard } from "@/components/CallScorecard";
import { PageHeader } from "@/components/shell/PageHeader";

export const metadata: Metadata = { title: "Call scorecard", description: "Upload a Telegram chat and see how every token called in it turned out, who calls well, and which exit rule would have worked best." };

export default function CallsPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Call scorecard">Upload a Telegram chat and see how every token called in it turned out, who calls well, and which exit rule would have worked best.</PageHeader>
      <CallScorecard />
    </div>
  );
}

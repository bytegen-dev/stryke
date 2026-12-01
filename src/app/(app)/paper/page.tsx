import type { Metadata } from "next";
import { PaperPanel } from "@/components/paper/PaperPanel";
import { PaperSearchButton } from "@/components/paper/PaperSearchButton";
import { PageHeader } from "@/components/shell/PageHeader";
import { DOC_PAGES } from "@/lib/links.ts";

export const metadata: Metadata = { title: "Paper trading", description: "Practice buying and selling with paper SOL at real prices." };

export default function PaperPage() {
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Paper trading" action={<PaperSearchButton />} learnMore={DOC_PAGES.paper}>{"Practice buying and selling with paper SOL,\nat the market's real prices."}</PageHeader>
      <PaperPanel />
    </div>
  );
}

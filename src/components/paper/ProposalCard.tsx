"use client";

import { FlaskConical } from "lucide-react";
import { describeProposal, type PaperProposal } from "@/lib/agent/paperTrade.ts";
import { PAPER_TRADE_EVENT } from "@/lib/paper/events.ts";

/**
 * A paper trade the CoTrader suggested, under its answer: what it is, and a button to review it. The CoTrader places nothing: the button opens the paper trade dialog with the
 * token and amount filled in, at the price of that moment, and nothing happens until the person approves it in their own wallet.
 */
export function ProposalCard({ proposal, agentId }: { proposal: PaperProposal; /** The CoTrader that suggested it, so it can say when it was made. */ agentId?: string }) {
  return (
    <div className="flex items-center gap-3 border border-border bg-secondary p-3">
      <div className="grid size-8 shrink-0 place-items-center border border-border text-primary">
        <FlaskConical className="size-4" strokeWidth={1.75} aria-hidden />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="text-xs text-muted-foreground">Paper trade</span>
        <span className="truncate text-sm font-bold">{describeProposal(proposal)}</span>
      </div>
      <button
        type="button"
        onClick={() => window.dispatchEvent(new CustomEvent(PAPER_TRADE_EVENT, { detail: { ...proposal, agentId } }))}
        className="inline-flex h-8 shrink-0 items-center border border-primary bg-primary px-3 text-xs font-bold text-primary-foreground transition-opacity hover:opacity-90"
      >
        Review
      </button>
    </div>
  );
}

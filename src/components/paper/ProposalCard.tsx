"use client";

import { useTranslations } from "next-intl";
import { ChartCandlestick, FlaskConical, UserRoundPlus } from "lucide-react";
import { describeProposal, type Proposal } from "@/lib/agent/paperTrade.ts";
import { describePerpProposal, isPerpProposal, perpExitsLine } from "@/lib/agent/perpTrade.ts";
import { isCopyProposal } from "@/lib/agent/copyProposal.ts";
import { COPY_CHANGE_EVENT, PAPER_TRADE_EVENT, PERP_TRADE_EVENT } from "@/lib/paper/events.ts";

/**
 * A paper trade the CoTrader suggested, under its answer: what it is, and a button to review it. The CoTrader places nothing: the button opens the trade dialog (spot or perps)
 * filled in, at the price of that moment, and nothing happens until the person goes ahead there.
 */
export function ProposalCard({ proposal, agentId }: { proposal: Proposal; /** The CoTrader that suggested it, so it can say when it was made. */ agentId?: string }) {
  const t = useTranslations("demo");
  const p = useTranslations("perps");
  if (isCopyProposal(proposal)) {
    const real = proposal.change.action === "follow" ? proposal.change.mode === "live" : false;
    return (
      <div className="flex items-center gap-3 border border-border bg-secondary p-3">
        <div className="grid size-8 shrink-0 place-items-center border border-border text-primary">
          <UserRoundPlus className="size-4" strokeWidth={1.75} aria-hidden />
        </div>
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="text-xs text-muted-foreground">{real ? p("copyChangeReal") : p("copyChange")}</span>
          <span className="line-clamp-2 text-sm font-bold">{proposal.summary}</span>
        </div>
        <button
          type="button"
          onClick={() => window.dispatchEvent(new CustomEvent(COPY_CHANGE_EVENT, { detail: { ...proposal, agentId } }))}
          className="inline-flex h-8 shrink-0 items-center border border-primary bg-primary px-3 text-xs font-bold text-primary-foreground transition-opacity hover:opacity-90"
        >
          {t("review")}
        </button>
      </div>
    );
  }
  const perp = isPerpProposal(proposal);
  const Icon = perp ? ChartCandlestick : FlaskConical;
  const exits = perp ? perpExitsLine(proposal) : "";
  return (
    <div className="flex items-center gap-3 border border-border bg-secondary p-3">
      <div className="grid size-8 shrink-0 place-items-center border border-border text-primary">
        <Icon className="size-4" strokeWidth={1.75} aria-hidden />
      </div>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="text-xs text-muted-foreground">{perp ? (proposal.live ? t("perpsReal") : t("demoPerps")) : t("demoTrade")}</span>
        <span className="truncate text-sm font-bold">{perp ? describePerpProposal(proposal) : describeProposal(proposal)}</span>
        {exits && <span className="truncate text-xs text-muted-foreground">{exits}</span>}
      </div>
      <button
        type="button"
        onClick={() => window.dispatchEvent(new CustomEvent(perp ? PERP_TRADE_EVENT : PAPER_TRADE_EVENT, { detail: { ...proposal, agentId } }))}
        className="inline-flex h-8 shrink-0 items-center border border-primary bg-primary px-3 text-xs font-bold text-primary-foreground transition-opacity hover:opacity-90"
      >
        {t("review")}
      </button>
    </div>
  );
}

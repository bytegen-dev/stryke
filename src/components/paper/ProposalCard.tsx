"use client";

import { useTranslations } from "next-intl";
import { Check, ChartCandlestick, Clock, FlaskConical, Target, UserRoundPlus, X } from "lucide-react";
import type { ReactNode } from "react";
import { describeProposal, type Proposal, type ProposalResult } from "@/lib/agent/paperTrade.ts";
import { describePerpProposal, isPerpProposal, perpExitsLine } from "@/lib/agent/perpTrade.ts";
import { describeStrikeProposal, isStrikeProposal } from "@/lib/agent/strikeProposal.ts";
import { isCopyProposal } from "@/lib/agent/copyProposal.ts";
import { describePredictProposal, isPredictProposal } from "@/lib/agent/predictProposal.ts";
import { COPY_CHANGE_EVENT, PAPER_TRADE_EVENT, PERP_TRADE_EVENT, PREDICT_TRADE_EVENT, STRIKE_TRADE_EVENT } from "@/lib/paper/events.ts";

/**
 * A paper trade the CoTrader suggested, under its answer: what it is, and a button to review it. The CoTrader places nothing: the button opens the trade dialog (spot or perps)
 * filled in, at the price of that moment, and nothing happens until the person goes ahead there.
 */
export function ProposalCard({ proposal, agentId, result = null, expired = false }: { proposal: Proposal; /** The CoTrader that suggested it, so it can say when it was made. */ agentId?: string; /** How its review ended: placed, closed without placing, or null while it waits. */ result?: ProposalResult | null; /** Too old to place: its price and odds have moved on. */ expired?: boolean }) {
  const t = useTranslations("demo");
  // Once it is placed the card says so, in place of the button. If the review was closed without placing, it says that and offers the review again as a quiet link.
  const action = (open: () => void): ReactNode =>
    result === "placed" ? (
      <span className="inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap border border-primary/40 bg-primary/10 px-3 text-xs font-bold text-primary">
        <Check className="size-3.5" aria-hidden /> {t("proposalDone")}
      </span>
    ) : expired ? (
      <span className="ml-auto inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap text-xs font-bold text-muted-foreground">
        <Clock className="size-3.5" aria-hidden /> {t("proposalExpired")}
      </span>
    ) : (
      <div className="ml-auto flex shrink-0 items-center gap-3">
        {result === "declined" && (
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-xs font-bold text-muted-foreground">
            <X className="size-3.5" aria-hidden /> {t("proposalDeclined")}
          </span>
        )}
        {result === "declined" ? (
          <button type="button" onClick={open} className="whitespace-nowrap text-xs text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground">
            {t("reviewAgain")}
          </button>
        ) : (
          <button type="button" onClick={open} className="inline-flex h-8 shrink-0 items-center border border-primary bg-primary px-3 text-xs font-bold text-primary-foreground transition-opacity hover:opacity-90">
            {t("review")}
          </button>
        )}
      </div>
    );
  const p = useTranslations("perps");
  if (isCopyProposal(proposal)) {
    const real = proposal.change.action === "follow" ? proposal.change.mode === "live" : false;
    return (
      <div className="flex flex-wrap items-center gap-3 border border-border bg-secondary p-3">
        <div className="grid size-8 shrink-0 place-items-center border border-border text-primary">
          <UserRoundPlus className="size-4" strokeWidth={1.75} aria-hidden />
        </div>
        <div className="flex min-w-0 flex-1 basis-44 flex-col">
          <span className="text-xs text-muted-foreground">{real ? p("copyChangeReal") : p("copyChange")}</span>
          <span className="line-clamp-2 text-sm font-bold">{proposal.summary}</span>
        </div>
        {action(() => window.dispatchEvent(new CustomEvent(COPY_CHANGE_EVENT, { detail: { ...proposal, agentId } })))}
      </div>
    );
  }
  if (isStrikeProposal(proposal)) {
    return (
      <div className="flex flex-wrap items-center gap-3 border border-border bg-secondary p-3">
        <div className="grid size-8 shrink-0 place-items-center border border-border text-primary">
          <ChartCandlestick className="size-4" strokeWidth={1.75} aria-hidden />
        </div>
        <div className="flex min-w-0 flex-1 basis-44 flex-col">
          <span className="text-xs text-muted-foreground">{proposal.net === "mainnet" ? p("strikeReal") : p("strikeTestOrder")}</span>
          <span className="line-clamp-2 text-sm font-bold">{describeStrikeProposal(proposal)}</span>
        </div>
        {action(() => window.dispatchEvent(new CustomEvent(STRIKE_TRADE_EVENT, { detail: { ...proposal, agentId } })))}
      </div>
    );
  }
  if (isPredictProposal(proposal)) {
    return (
      <div className="flex flex-wrap items-center gap-3 border border-border bg-secondary p-3">
        <div className="grid size-8 shrink-0 place-items-center border border-border text-primary">
          <Target className="size-4" strokeWidth={1.75} aria-hidden />
        </div>
        <div className="flex min-w-0 flex-1 basis-44 flex-col">
          <span className="text-xs text-muted-foreground">{proposal.live ? t("predictLive") : t("predictTrade")}</span>
          <span className="line-clamp-2 text-sm font-bold">{describePredictProposal(proposal)}</span>
          <span className="line-clamp-2 text-xs text-muted-foreground">{proposal.question}</span>
        </div>
        {action(() => window.dispatchEvent(new CustomEvent(PREDICT_TRADE_EVENT, { detail: { ...proposal, agentId } })))}
      </div>
    );
  }
  const perp = isPerpProposal(proposal);
  const Icon = perp ? ChartCandlestick : FlaskConical;
  const exits = perp ? perpExitsLine(proposal) : "";
  return (
    <div className="flex flex-wrap items-center gap-3 border border-border bg-secondary p-3">
      <div className="grid size-8 shrink-0 place-items-center border border-border text-primary">
        <Icon className="size-4" strokeWidth={1.75} aria-hidden />
      </div>
      <div className="flex min-w-0 flex-1 basis-44 flex-col">
        <span className="text-xs text-muted-foreground">{perp ? (proposal.live ? t("perpsReal") : t("demoPerps")) : t("demoTrade")}</span>
        <span className="line-clamp-2 text-sm font-bold">{perp ? describePerpProposal(proposal) : describeProposal(proposal)}</span>
        {exits && <span className="truncate text-xs text-muted-foreground">{exits}</span>}
      </div>
      {action(() => window.dispatchEvent(new CustomEvent(perp ? PERP_TRADE_EVENT : PAPER_TRADE_EVENT, { detail: { ...proposal, agentId } })))}
    </div>
  );
}

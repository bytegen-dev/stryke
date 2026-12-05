"use client";

import { ArrowLeftRight, Eye, EyeOff, ExternalLink, MoreHorizontal } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { GainPill, Pill } from "@/components/kit/kit";
import { ShareButton } from "@/components/PnlCardDialog";
import { TokenLogo } from "@/components/TokenLogo";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useMoney } from "@/components/SettingsProvider";
import { useTokenBriefs } from "@/components/useTokenBriefs";
import type { TokenBrief } from "@/lib/tokens/batch.ts";
import { ago } from "@/lib/ago.ts";
import { shortMint } from "@/lib/format.ts";
import { paperTokenHref } from "@/lib/paper/link.ts";
import type { ClosedPaperTrade } from "@/lib/paper/history.ts";
import { LAMPORTS_PER_SOL } from "@/lib/paper/program.ts";
import { cn } from "@/lib/utils";

const sol = (lamports: bigint) => Number(lamports) / LAMPORTS_PER_SOL;

/**
 * The finished paper trades, newest first: what was invested, what came out and the gain, how long it was held and when it closed. A menu on each (trade the token, view the
 * sell's transaction, hide the trade), then Share P&L beside it. The token's name and picture are read here (a token sold in full is not among the open ones) and passed to both.
 */
export function PaperHistoryRows({ trades, now, onShare, onTrade, isHidden, onHide }: { trades: ClosedPaperTrade[]; now: number; onShare: (t: ClosedPaperTrade, brief: TokenBrief | undefined) => void; onTrade: (mint: string, brief: TokenBrief | undefined) => void; isHidden: (t: ClosedPaperTrade) => boolean; onHide: (t: ClosedPaperTrade, on: boolean) => void }) {
  const fmt = useMoney();
  const briefs = useTokenBriefs([...new Set(trades.map((t) => t.mint))]);
  const [menu, setMenu] = useState<string | null>(null);
  const item = "flex h-10 w-full items-center gap-2.5 px-2.5 text-left text-sm font-bold transition-colors hover:bg-secondary disabled:pointer-events-none disabled:opacity-40";
  return (
    <ul>
      {trades.map((t) => {
        const brief = briefs[t.mint];
        const name = brief?.symbol || shortMint(t.mint);
        const held = t.openedAt !== null && t.closedAt !== null ? ago(t.openedAt, t.closedAt).replace(" ago", "") : null;
        return (
          <li key={t.signature} className={cn("grid grid-cols-[auto_1fr_auto_auto] items-center gap-x-4 gap-y-2 border-b border-border/60 py-3.5 last:border-b-0", isHidden(t) && "opacity-60")}>
            <TokenLogo logo={brief?.logo ?? null} alt={brief?.altLogos} mint={t.mint} size={36} />
            <div className="flex min-w-0 flex-col gap-0.5">
              <Link href={paperTokenHref(t.mint)} title={t.mint} className="w-fit font-bold underline-offset-4 hover:text-primary hover:underline">{name}</Link>
              <span className="truncate text-xs text-muted-foreground">
                Invested {fmt(sol(t.invested), "SOL")}
                {held && <> &middot; held {held}</>}
                {t.closedAt !== null && <> &middot; closed {ago(t.closedAt, now)}</>}
              </span>
            </div>
            <div className="flex flex-col items-end gap-1">
              <span className="font-bold tabular-nums">{fmt(sol(t.received), "SOL")}</span>
              {t.pct !== null ? <GainPill pct={t.pct} /> : <Pill>Closed</Pill>}
            </div>
            <span className="flex items-center gap-2">
            <Popover open={menu === t.signature} onOpenChange={(o) => setMenu(o ? t.signature : null)}>
              <PopoverTrigger asChild>
                <button type="button" aria-label={`Actions for the ${name} trade`} className="grid size-9 shrink-0 place-items-center border border-border text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground">
                  <MoreHorizontal className="size-4" aria-hidden />
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-48 gap-0 rounded-none border border-border bg-card p-1 shadow-none ring-0">
                <button type="button" onClick={() => { setMenu(null); onTrade(t.mint, brief); }} className={item}>
                  <ArrowLeftRight className="size-4 shrink-0" aria-hidden /> Trade
                </button>
                <a href={`https://solscan.io/tx/${t.signature}?cluster=devnet`} target="_blank" rel="noopener noreferrer" className={item}>
                  <ExternalLink className="size-4 shrink-0" aria-hidden /> View tx
                </a>
                <button type="button" onClick={() => { setMenu(null); onHide(t, !isHidden(t)); }} className={item}>
                  {isHidden(t) ? <Eye className="size-4 shrink-0" aria-hidden /> : <EyeOff className="size-4 shrink-0" aria-hidden />} {isHidden(t) ? "Show" : "Hide"}
                </button>
              </PopoverContent>
            </Popover>
            <ShareButton disabled={t.pct === null} onClick={() => onShare(t, brief)} />
            </span>
          </li>
        );
      })}
    </ul>
  );
}

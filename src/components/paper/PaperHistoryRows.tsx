"use client";

import { ArrowLeftRight, ExternalLink, MoreHorizontal, Share2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { GainPill, Pill } from "@/components/kit/kit";
import { TokenLogo } from "@/components/TokenLogo";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useMoney } from "@/components/SettingsProvider";
import { useTokenBriefs } from "@/components/useTokenBriefs";
import { ago } from "@/lib/ago.ts";
import { shortMint } from "@/lib/format.ts";
import { paperTokenHref } from "@/lib/paper/link.ts";
import type { PaperTrade } from "@/lib/paper/history.ts";
import { LAMPORTS_PER_SOL } from "@/lib/paper/program.ts";
import { rawToWhole } from "@/lib/paper/trade.ts";
import { fmtAmount } from "@/components/TradeDialog";

const sol = (lamports: bigint) => Number(lamports) / LAMPORTS_PER_SOL;
/** What a sell's tokens cost and the gain on it, in percent (null for a buy, or when the cost is not known). */
export function sellGain(t: PaperTrade): { cost: number; pct: number } | null {
  if (t.side !== "sell") return null;
  const cost = sol(t.lamports - t.pnlLamports);
  return cost > 0 ? { cost, pct: (sol(t.pnlLamports) / cost) * 100 } : null;
}

/** The trades made in the paper account, newest first: what was bought or sold, for how much, and on a sell the gain. A menu on each: share the gain, trade the token, see the transaction. */
export function PaperHistoryRows({ trades, now, onShare, onTrade }: { trades: PaperTrade[]; now: number; onShare: (t: PaperTrade) => void; onTrade: (mint: string) => void }) {
  const fmt = useMoney();
  const briefs = useTokenBriefs([...new Set(trades.map((t) => t.mint))]);
  const [menu, setMenu] = useState<string | null>(null);
  const item = "flex h-10 w-full items-center gap-2.5 px-2.5 text-left text-sm font-bold transition-colors hover:bg-secondary disabled:pointer-events-none disabled:opacity-40";
  return (
    <ul>
      {trades.map((t) => {
        const brief = briefs[t.mint];
        const name = brief?.symbol || shortMint(t.mint);
        const gain = sellGain(t);
        return (
          <li key={`${t.signature}-${t.tradeNumber}`} className="grid grid-cols-[auto_1fr_auto_auto] items-center gap-x-4 gap-y-2 border-b border-border/60 py-3.5 last:border-b-0">
            <TokenLogo logo={brief?.logo ?? null} alt={brief?.altLogos} mint={t.mint} size={36} />
            <div className="flex min-w-0 flex-col gap-0.5">
              <Link href={paperTokenHref(t.mint)} title={t.mint} className="w-fit font-bold underline-offset-4 hover:text-primary hover:underline">{name}</Link>
              <span className="truncate text-xs text-muted-foreground">
                {t.side === "buy" ? "Bought" : "Sold"} {fmtAmount(rawToWhole(t.tokenAmount, t.decimals))}
                {t.time !== null && <> &middot; {ago(t.time, now)}</>}
              </span>
            </div>
            <div className="flex flex-col items-end gap-1">
              <span className="font-bold tabular-nums">{fmt(sol(t.lamports), "SOL")}</span>
              {gain ? <GainPill pct={gain.pct} /> : <Pill>{t.side === "buy" ? "Buy" : "Sell"}</Pill>}
            </div>
            <Popover open={menu === t.signature} onOpenChange={(o) => setMenu(o ? t.signature : null)}>
              <PopoverTrigger asChild>
                <button type="button" aria-label={`Actions for this ${name} trade`} className="grid size-9 shrink-0 place-items-center border border-border text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground">
                  <MoreHorizontal className="size-4" aria-hidden />
                </button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-48 gap-0 rounded-none border border-border bg-card p-1 shadow-none ring-0">
                <button type="button" disabled={!gain} title={gain ? undefined : "Only a sell has a gain to share"} onClick={() => { setMenu(null); onShare(t); }} className={item}>
                  <Share2 className="size-4 shrink-0" aria-hidden /> Share P&amp;L
                </button>
                <button type="button" onClick={() => { setMenu(null); onTrade(t.mint); }} className={item}>
                  <ArrowLeftRight className="size-4 shrink-0" aria-hidden /> Trade
                </button>
                <a href={`https://solscan.io/tx/${t.signature}?cluster=devnet`} target="_blank" rel="noopener noreferrer" className={item}>
                  <ExternalLink className="size-4 shrink-0" aria-hidden /> See it on Solscan
                </a>
              </PopoverContent>
            </Popover>
          </li>
        );
      })}
    </ul>
  );
}

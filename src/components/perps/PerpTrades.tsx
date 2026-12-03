"use client";

import { ArrowLeftRight, CandlestickChart, History, Layers, LogOut, MoreHorizontal, Target } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { EmptyState, Pill, Section } from "@/components/kit/kit";
import { Marquee } from "@/components/kit/Marquee";
import { MarketIcon, marketIconPicture } from "@/components/perps/MarketIcon";
import { fmtSize, PerpOrderDialog } from "@/components/perps/PerpOrderDialog";
import { PerpCloseDialog, PerpExitsDialog } from "@/components/perps/PerpPositionDialogs";
import { PnlCardDialog, ShareButton } from "@/components/PnlCardDialog";
import { useMoney, useSettings } from "@/components/SettingsProvider";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ago } from "@/lib/ago.ts";
import { paperPerpHref } from "@/lib/paper/link.ts";
import type { PerpMarket } from "@/lib/perps/markets.ts";
import type { AccountView, ClosedPerp, PositionView } from "@/lib/perps/paper.ts";
import { heldFor, type PnlCardData } from "@/lib/pnlCard.ts";
import type { PerpAction } from "@/lib/server/paperPerps.ts";
import { fmtPrice } from "@/lib/tokens/format.ts";
import { cn } from "@/lib/utils";

const REASON: Record<ClosedPerp["reason"], string> = { close: "Closed", stop: "Stop", trim: "Take-profit", liquidated: "Liquidated" };

/** A position or a finished trade as a P&L card: the gain on the margin put in, with the side and leverage under the market's name. */
function perpCard(t: { market: string; symbol: string; side: "long" | "short"; leverage: number; marginIn: number; openedAt: number }, pnl: number | null, closedAt: number | null, hide: boolean): PnlCardData | null {
  if (pnl === null || !(t.marginIn > 0)) return null;
  return {
    symbol: t.symbol,
    name: `${t.side === "long" ? "Long" : "Short"} ${t.leverage}x`,
    mint: t.market,
    logo: marketIconPicture(t.market),
    kind: closedAt === null ? "position" : "closed",
    paper: true,
    pct: (pnl / t.marginIn) * 100,
    put: hide ? null : t.marginIn,
    worth: hide ? null : t.marginIn + pnl,
    unit: "USD",
    openedAt: t.openedAt,
    closedAt,
    roundLogo: true,
    link: "replay.money/perps",
    doodle: "hyperliquid",
  };
}

/** A gain or loss in money, with its sign, in mint or red. */
function Signed({ amount, className }: { amount: number; className?: string }) {
  const fmt = useMoney();
  return <span className={cn("font-bold tabular-nums", amount > 0 ? "text-primary" : amount < 0 ? "text-destructive" : "text-muted-foreground", className)}>{`${amount > 0 ? "+" : ""}${fmt(amount, "USD")}`}</span>;
}

/** A percent with its sign in a pill, mint or red, with one decimal under 10%. */
function PctPill({ pct }: { pct: number | null }) {
  if (pct === null) return <Pill>n/a</Pill>;
  const abs = Math.abs(pct);
  return <Pill tone={pct >= 0 ? "good" : "bad"}>{`${pct >= 0 ? "+" : "-"}${abs < 10 ? abs.toFixed(1) : abs.toFixed(0)}%`}</Pill>;
}

const SidePill = ({ side, leverage }: { side: "long" | "short"; leverage: number }) => <Pill tone={side === "long" ? "good" : "bad"}>{`${side === "long" ? "Long" : "Short"} ${leverage}x`}</Pill>;

const rowClass = "marquee-group grid grid-cols-[1fr_auto_auto] items-center gap-x-4 gap-y-1.5 border-b border-border/60 py-3.5 last:border-b-0 sm:gap-x-10";

/**
 * The open positions and finished trades, as rows with their menu (Trade, Close, SL & TP) and Share P&L, and the dialogs those open. With `market`, only that market's,
 * and the ticker is not a link (the page is already the market's); otherwise the ticker opens the market's page. `empty` is what to do when there are no positions.
 */
export function PerpTrades({ account, markets, byName, act, market, empty }: { account: AccountView; markets: PerpMarket[] | null; byName: Map<string, PerpMarket>; act: (a: PerpAction) => Promise<string | null>; market?: string; empty: { text: string; action?: ReactNode } }) {
  const fmt = useMoney();
  const { settings } = useSettings();
  const [view, setView] = useState<"positions" | "history">("positions");
  const [menu, setMenu] = useState<string | null>(null);
  const [closing, setClosing] = useState<PositionView | null>(null);
  const [editing, setEditing] = useState<PositionView | null>(null);
  const [card, setCard] = useState<PnlCardData | null>(null);
  const [orderFor, setOrderFor] = useState<PerpMarket | null>(null);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const id = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 30_000);
    return () => clearInterval(id);
  }, []);

  const positions = market ? account.positions.filter((p) => p.market === market) : account.positions;
  const history = market ? account.history.filter((t) => t.market === market) : account.history;
  // A position or trade from a market that has since gone is still shown, from what was stored.
  const open = (p: PositionView) => byName.get(p.market) ?? null;

  /** The market's icon and ticker: a link to its page, except on that page. */
  const ticker = (t: { market: string; symbol: string }) =>
    market ? (
      <>
        <MarketIcon market={t.market} symbol={t.symbol} size={28} />
        <strong>{t.symbol}</strong>
      </>
    ) : (
      <Link href={paperPerpHref(t.market)} className="inline-flex items-center gap-2 underline-offset-4 transition-colors hover:text-primary hover:underline">
        <MarketIcon market={t.market} symbol={t.symbol} size={28} />
        <strong>{t.symbol}</strong>
      </Link>
    );

  const rowMenu = (p: PositionView) => {
    const item = "flex h-10 w-full items-center gap-2.5 px-2.5 text-left text-sm font-bold transition-colors hover:bg-secondary disabled:pointer-events-none disabled:opacity-40";
    return (
      <Popover open={menu === p.id} onOpenChange={(o) => setMenu(o ? p.id : null)}>
        <PopoverTrigger asChild>
          <button type="button" aria-label={`Actions for ${p.symbol}`} className="grid size-9 shrink-0 place-items-center border border-border text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground">
            <MoreHorizontal className="size-4" aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-56 gap-0 rounded-none border border-border bg-card p-1 shadow-none ring-0">
          <button type="button" disabled={!open(p)} onClick={() => { const m = open(p); setMenu(null); if (m) setOrderFor(m); }} className={item}>
            <ArrowLeftRight className="size-4 shrink-0" aria-hidden /> Trade
          </button>
          <button type="button" disabled={!open(p)} onClick={() => { setMenu(null); setClosing(p); }} className={item}>
            <LogOut className="size-4 shrink-0" aria-hidden /> Close
          </button>
          <button type="button" onClick={() => { setMenu(null); setEditing(p); }} className={item}>
            <Target className="size-4 shrink-0" aria-hidden /> SL &amp; TP
          </button>
        </PopoverContent>
      </Popover>
    );
  };

  const positionsList =
    positions.length === 0 ? (
      <EmptyState icon={CandlestickChart} title="No open positions" action={empty.action}>
        {empty.text}
      </EmptyState>
    ) : (
      <ul className="px-4">
        {positions.map((p) => (
          <li key={p.id} className={rowClass}>
            <span className="flex min-w-0 flex-wrap items-center gap-2">
              {ticker(p)}
              <SidePill side={p.side} leverage={p.leverage} />
            </span>
            <div className="flex flex-col items-end gap-1 sm:row-span-2">
              {p.unrealizedPnl === null ? <span className="text-muted-foreground">n/a</span> : <Signed amount={p.unrealizedPnl} />}
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                Margin {fmt(p.marginIn, "USD")} <PctPill pct={p.roePct} />
              </span>
            </div>
            <span className="flex items-center gap-2 sm:row-span-2">
              {rowMenu(p)}
              <ShareButton disabled={p.unrealizedPnl === null} onClick={() => setCard(perpCard(p, p.unrealizedPnl, null, settings.hideBalances))} />
            </span>
            {/* The details on one line, under the name: the whole width of the row on a phone, beside the result on wider screens. Pointing at the row slides it along. */}
            <Marquee onHover className="col-span-3 min-w-0 text-xs leading-relaxed text-muted-foreground sm:col-span-1">
              {fmtSize(p.size)} {p.symbol} · Entry {fmtPrice(p.entryPx)} · Now {fmtPrice(p.markPx)} · <span className="text-destructive">Liq {p.liquidationPx === null ? "none" : fmtPrice(p.liquidationPx)}</span>
              {p.stopPx !== null && ` · SL ${fmtPrice(p.stopPx)}`}
              {p.trims.map((t) => ` · TP ${fmtPrice(t.px)} (${Math.round(t.fraction * 100)}%)`).join("")} · opened {ago(p.openedAt, now)}
            </Marquee>
          </li>
        ))}
      </ul>
    );

  const historyList =
    history.length === 0 ? (
      <EmptyState icon={History} title="No finished trades yet">Closed positions show here.</EmptyState>
    ) : (
      <ul className="px-4">
        {history.map((t) => (
          <li key={t.id} className={rowClass}>
            <span className="flex min-w-0 flex-wrap items-center gap-2">
              {ticker(t)}
              <SidePill side={t.side} leverage={t.leverage} />
              <Pill tone={t.reason === "liquidated" ? "bad" : "muted"}>{REASON[t.reason]}</Pill>
            </span>
            <div className="flex flex-col items-end gap-1 sm:row-span-2">
              <Signed amount={t.pnl} />
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                Margin {fmt(t.marginIn, "USD")} <PctPill pct={t.marginIn > 0 ? (t.pnl / t.marginIn) * 100 : null} />
              </span>
            </div>
            <ShareButton className="sm:row-span-2" disabled={!(t.marginIn > 0)} onClick={() => setCard(perpCard(t, t.pnl, t.closedAt, settings.hideBalances))} />
            <Marquee onHover className="col-span-3 min-w-0 text-xs leading-relaxed text-muted-foreground sm:col-span-1">
              {fmtSize(t.size)} {t.symbol} · {fmtPrice(t.entryPx)} to {fmtPrice(t.exitPx)} · held {heldFor(t.openedAt, t.closedAt, now)} · closed {ago(t.closedAt, now)}
            </Marquee>
          </li>
        ))}
      </ul>
    );

  return (
    <>
      <Section
        title="Trades"
        icon={ArrowLeftRight}
        action={
          <div role="tablist" aria-label="Positions or history" className="flex items-center border border-border">
            {(["positions", "history"] as const).map((v) => (
              <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)} className={cn("inline-flex h-9 items-center gap-2 px-3 text-sm font-bold transition-colors", view === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
                {v === "positions" ? <Layers className="size-4" aria-hidden /> : <History className="size-4" aria-hidden />}
                {v === "positions" ? "Positions" : "History"}
              </button>
            ))}
          </div>
        }
      >
        {view === "positions" ? positionsList : historyList}
      </Section>

      {orderFor && markets && <PerpOrderDialog key={orderFor.name} open onClose={() => setOrderFor(null)} markets={markets} balance={account.balance} act={act} initial={orderFor} positions={account.positions} />}
      {closing && <PerpCloseDialog key={closing.id} position={account.positions.find((x) => x.id === closing.id) ?? closing} onClose={() => setClosing(null)} act={act} />}
      <PnlCardDialog card={card} onClose={() => setCard(null)} />
      {editing && <PerpExitsDialog key={editing.id} position={editing} onClose={() => setEditing(null)} act={act} />}
    </>
  );
}

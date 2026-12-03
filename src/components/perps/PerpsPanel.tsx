"use client";

import { ArrowLeftRight, CandlestickChart, Coins, History, Layers, LogOut, MoreHorizontal, RotateCcw, Target, Wallet } from "lucide-react";
import { useEffect, useState } from "react";
import { EmptyState, Pill, Section, StatTile } from "@/components/kit/kit";
import { Modal } from "@/components/kit/Modal";
import { MarketList } from "@/components/perps/MarketPicker";
import { MarkLoader } from "@/components/MarkLoader";
import { PnlCardDialog, ShareButton } from "@/components/PnlCardDialog";
import { fmtSize, PerpOrderDialog } from "@/components/perps/PerpOrderDialog";
import { PerpCloseDialog, PerpExitsDialog } from "@/components/perps/PerpPositionDialogs";
import { usePaperPerps } from "@/components/perps/usePaperPerps";
import { useFigure, useMoney, useSettings } from "@/components/SettingsProvider";
import { PerpsSkeleton } from "@/components/skeletons";
import { Marquee } from "@/components/kit/Marquee";
import { MarketIcon, marketIconPicture } from "@/components/perps/MarketIcon";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { ago } from "@/lib/ago.ts";
import { heldFor, type PnlCardData } from "@/lib/pnlCard.ts";
import type { PerpMarket } from "@/lib/perps/markets.ts";
import { PAPER_PERPS_START, type ClosedPerp, type PositionView } from "@/lib/perps/paper.ts";
import { fmtPrice } from "@/lib/tokens/format.ts";
import { cn } from "@/lib/utils";

const link = "inline-flex h-11 items-center px-1 text-sm font-bold underline underline-offset-4 hover:text-primary";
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

/**
 * Paper perps: longs and shorts with leverage on Hyperliquid's real markets, with paper USDC that Replay keeps. The account's equity, result, margin in use and what is free;
 * the open positions with their liquidation price, stop and take-profit; and the finished trades. A position starts from the market search (`searching`, from the search
 * button at the top of the screen): choosing a market opens the order for it.
 */
export function PerpsPanel({ searching, setSearching }: { searching: boolean; setSearching: (on: boolean) => void }) {
  const { account, markets, byName, failed, act, retry } = usePaperPerps();
  const fmt = useMoney();
  const figure = useFigure();
  const [view, setView] = useState<"positions" | "history">("positions");
  const [menu, setMenu] = useState<string | null>(null);
  const [closing, setClosing] = useState<PositionView | null>(null);
  const [editing, setEditing] = useState<PositionView | null>(null);
  const [card, setCard] = useState<PnlCardData | null>(null);
  const { settings } = useSettings();
  const [resetting, setResetting] = useState(false);
  /** The market an order is being opened for, once one is chosen from the search. */
  const [orderFor, setOrderFor] = useState<PerpMarket | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  useEffect(() => {
    const id = setInterval(() => setNow(Math.floor(Date.now() / 1000)), 30_000);
    return () => clearInterval(id);
  }, []);

  if (!account) {
    if (!failed) return <PerpsSkeleton />;
    return (
      <Section title="Perps" icon={CandlestickChart}>
        <EmptyState icon={CandlestickChart} title="Your paper perps couldn't be read" action={<button type="button" onClick={retry} className={link}>Try again</button>}>
          Hyperliquid&apos;s prices may be unavailable for a moment. Check your connection, then try again.
        </EmptyState>
      </Section>
    );
  }

  const inPositions = account.positions.reduce((s, p) => s + p.margin + (p.unrealizedPnl ?? 0), 0);
  const tone = account.totalPnl > 0.005 ? "good" : account.totalPnl < -0.005 ? "bad" : undefined;
  // A position or trade from a market that has since gone is still shown, from what was stored.
  const open = (p: PositionView) => byName.get(p.market) ?? null;

  const rowMenu = (p: PositionView) => {
    const item = "flex h-10 w-full items-center gap-2.5 px-2.5 text-left text-sm font-bold transition-colors hover:bg-secondary";
    return (
      <Popover open={menu === p.id} onOpenChange={(o) => setMenu(o ? p.id : null)}>
        <PopoverTrigger asChild>
          <button type="button" aria-label={`Actions for ${p.symbol}`} className="grid size-9 shrink-0 place-items-center border border-border text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground">
            <MoreHorizontal className="size-4" aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-56 gap-0 rounded-none border border-border bg-card p-1 shadow-none ring-0">
          <button type="button" disabled={!open(p)} onClick={() => { const m = open(p); setMenu(null); if (m) setOrderFor(m); }} className={cn(item, "disabled:pointer-events-none disabled:opacity-40")}>
            <ArrowLeftRight className="size-4 shrink-0" aria-hidden /> Trade
          </button>
          <button type="button" disabled={!open(p)} onClick={() => { setMenu(null); setClosing(p); }} className={cn(item, "disabled:pointer-events-none disabled:opacity-40")}>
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
    account.positions.length === 0 ? (
      <EmptyState icon={CandlestickChart} title="No open positions" action={markets && <button type="button" onClick={() => setSearching(true)} className={link}>Open a position</button>}>
        Go long or short on crypto and stocks with paper money.
      </EmptyState>
    ) : (
      <ul className="px-4">
        {account.positions.map((p) => (
          <li key={p.id} className="marquee-group grid grid-cols-[1fr_auto_auto] items-center gap-x-4 gap-y-1.5 border-b sm:gap-x-10 border-border/60 py-3.5 last:border-b-0">
            <span className="flex min-w-0 flex-wrap items-center gap-2">
              <MarketIcon market={p.market} symbol={p.symbol} size={28} />
              <strong>{p.symbol}</strong>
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
            <Marquee onHover className="col-span-3 min-w-0 text-xs sm:col-span-1 leading-relaxed text-muted-foreground">
              {fmtSize(p.size)} {p.symbol} · Entry {fmtPrice(p.entryPx)} · Now {fmtPrice(p.markPx)} · <span className="text-destructive">Liq {p.liquidationPx === null ? "none" : fmtPrice(p.liquidationPx)}</span>
              {p.stopPx !== null && ` · SL ${fmtPrice(p.stopPx)}`}
              {p.trims.map((t) => ` · TP ${fmtPrice(t.px)} (${Math.round(t.fraction * 100)}%)`).join("")} · opened {ago(p.openedAt, now)}
            </Marquee>
          </li>
        ))}
      </ul>
    );

  const historyList =
    account.history.length === 0 ? (
      <EmptyState icon={History} title="No finished trades yet">Closed positions show here.</EmptyState>
    ) : (
      <ul className="px-4">
        {account.history.map((t) => (
          <li key={t.id} className="marquee-group grid grid-cols-[1fr_auto_auto] items-center gap-x-4 gap-y-1.5 border-b sm:gap-x-10 border-border/60 py-3.5 last:border-b-0">
            <span className="flex min-w-0 flex-wrap items-center gap-2">
              <MarketIcon market={t.market} symbol={t.symbol} size={28} />
              <strong>{t.symbol}</strong>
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
            <Marquee onHover className="col-span-3 min-w-0 text-xs sm:col-span-1 leading-relaxed text-muted-foreground">
              {fmtSize(t.size)} {t.symbol} · {fmtPrice(t.entryPx)} to {fmtPrice(t.exitPx)} · held {heldFor(t.openedAt, t.closedAt, now)} · closed {ago(t.closedAt, now)}
            </Marquee>
          </li>
        ))}
      </ul>
    );

  const reset = async () => {
    setBusy(true);
    setError(null);
    const err = await act({ action: "reset" });
    setBusy(false);
    if (err) setError(err);
    else setResetting(false);
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="grid auto-rows-fr grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={Wallet} label="Equity" value={figure(account.equity, "USD").main} />
        <StatTile icon={Target} label="P&L" value={`${account.totalPnl > 0.005 ? "+" : ""}${figure(account.totalPnl, "USD").main}`} tone={tone} hint={`${((account.totalPnl / PAPER_PERPS_START) * 100).toFixed(2)}% all time`} />
        <StatTile icon={Layers} label="Positions" value={figure(inPositions, "USD").main} hint={`${account.positions.length} open`} />
        <StatTile icon={Coins} label="Available" value={figure(account.balance, "USD").main} />
      </div>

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

      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <p className="max-w-md text-xs leading-relaxed text-muted-foreground">Paper money. Prices, fees and funding come from Hyperliquid.</p>
        {(account.positions.length > 0 || account.history.length > 0) && (
          <button type="button" onClick={() => setResetting(true)} className="inline-flex h-9 shrink-0 items-center gap-2 border border-destructive/50 px-4 text-sm font-bold text-destructive transition-colors hover:border-destructive hover:bg-destructive hover:text-white">
            <RotateCcw className="size-4" aria-hidden /> Reset account
          </button>
        )}
      </div>

      <Modal open={searching && !!markets} onClose={() => setSearching(false)} title="Search for a market or commodity" className="gap-4 sm:max-w-lg">
        <div className="border border-border">
          {markets && (
            <MarketList
              markets={markets}
              value={null}
              onPick={(m) => {
                setSearching(false);
                setOrderFor(m);
              }}
            />
          )}
        </div>
      </Modal>
      {orderFor && markets && <PerpOrderDialog key={orderFor.name} open onClose={() => setOrderFor(null)} markets={markets} balance={account.balance} act={act} initial={orderFor} positions={account.positions} />}
      {closing && <PerpCloseDialog key={closing.id} position={account.positions.find((x) => x.id === closing.id) ?? closing} onClose={() => setClosing(null)} act={act} />}
      <PnlCardDialog card={card} onClose={() => setCard(null)} />
      {editing && <PerpExitsDialog key={editing.id} position={editing} onClose={() => setEditing(null)} act={act} />}
      <Modal open={resetting} onClose={() => !busy && setResetting(false)} title="Reset your paper perps" className="sm:max-w-md">
        <div className="flex flex-col gap-4">
          <p className="text-sm leading-relaxed text-muted-foreground">Closes every position, clears your history and sets your balance back to {fmt(PAPER_PERPS_START, "USD")}. This can&apos;t be undone.</p>
          {error && <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm font-bold">{error}</p>}
          <div className="flex flex-wrap items-center justify-end gap-3">
            <button type="button" onClick={() => setResetting(false)} disabled={busy} className={link}>Cancel</button>
            <button type="button" onClick={() => void reset()} disabled={busy} className="inline-flex h-11 items-center gap-2 border border-destructive bg-destructive px-6 text-sm font-bold text-white transition-opacity hover:opacity-90 disabled:opacity-50">
              {busy ? <MarkLoader className="size-4" /> : <RotateCcw className="size-4" aria-hidden />} Reset account
            </button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

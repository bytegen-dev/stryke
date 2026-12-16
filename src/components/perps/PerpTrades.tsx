"use client";

import { ArrowLeftRight, CandlestickChart, History, Layers, LogOut, MoreHorizontal, Target } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useState, type ReactNode } from "react";
import { EmptyState, Pill, Section } from "@/components/kit/kit";
import { Marquee } from "@/components/kit/Marquee";
import { MarketIcon } from "@/components/perps/MarketIcon";
import { perpCard } from "@/components/perps/perpCard";
import { ProviderMark } from "@/components/perps/ProviderMark";
import { fmtSize, PerpOrderDialog } from "@/components/perps/PerpOrderDialog";
import { PerpCloseDialog, PerpExitsDialog } from "@/components/perps/PerpPositionDialogs";
import { PnlCardDialog, ShareButton } from "@/components/PnlCardDialog";
import { useMoney, useSettings } from "@/components/SettingsProvider";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { useAgo } from "@/components/useAgo";
import { paperPerpHref } from "@/lib/paper/link.ts";
import type { PerpMarket } from "@/lib/perps/markets.ts";
import type { PerpProvider } from "@/lib/perps/providers.ts";
import { netPnl, type AccountView, type ClosedPerp, type PositionView } from "@/lib/perps/paper.ts";
import { type PnlCardData } from "@/lib/pnlCard.ts";
import type { PerpAction } from "@/lib/perps/signed.ts";
import { fmtPrice } from "@/lib/tokens/format.ts";
import { cn } from "@/lib/utils";

const REASON = { close: "reasonClose", stop: "reasonStop", trim: "reasonTrim", liquidated: "reasonLiquidated" } as const satisfies Record<ClosedPerp["reason"], string>;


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

/** Long or short, with the leverage when it is known (a live trade's history has none). */
function SidePill({ side, leverage }: { side: "long" | "short"; leverage: number }) {
  const t = useTranslations("perps");
  return <Pill tone={side === "long" ? "good" : "bad"}>{leverage > 0 ? t("sideLev", { side: t(side), leverage }) : t(side)}</Pill>;
}

const rowClass = "marquee-group grid grid-cols-[1fr_auto_auto] items-center gap-x-4 gap-y-1.5 border-b border-border/60 py-3.5 last:border-b-0 sm:gap-x-10";

/**
 * The open positions and finished trades, as rows with their menu (Trade, Close, SL & TP) and Share P&L, and the dialogs those open. With `market`, only that market's,
 * and the ticker is not a link (the page is already the market's); otherwise the ticker opens the market's page. `empty` is what to do when there are no positions.
 */
export function PerpTrades({ account, markets, byName, act, market, empty, linkMarkets = true, provider }: { account: AccountView; markets: PerpMarket[] | null; byName: Map<string, PerpMarket>; act: (a: PerpAction) => Promise<string | null>; market?: string; empty: { text: string; action?: ReactNode }; /** Whether a ticker opens its paper market page (not on live perps). */ linkMarkets?: boolean; /** The provider every row is on, where its markets carry no provider in their name (a live account, Jupiter's copied trades); otherwise each row's is read from its market. */ provider?: PerpProvider }) {
  const t = useTranslations("perps");
  const ago = useAgo();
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
  const ticker = (t: { market: string; symbol: string }) => (
    <>
      {market || !linkMarkets ? (
        <>
          <MarketIcon market={t.market} symbol={t.symbol} size={28} />
          <strong>{t.symbol}</strong>
        </>
      ) : (
        <Link href={paperPerpHref(t.market)} className="inline-flex items-center gap-2 underline-offset-4 transition-colors hover:text-primary hover:underline">
          <MarketIcon market={t.market} symbol={t.symbol} size={28} />
          <strong>{t.symbol}</strong>
        </Link>
      )}
      <ProviderMark market={t.market} provider={provider} />
    </>
  );

  const rowMenu = (p: PositionView) => {
    const item = "flex h-10 w-full items-center gap-2.5 px-2.5 text-left text-sm font-bold transition-colors hover:bg-secondary disabled:pointer-events-none disabled:opacity-40";
    return (
      <Popover open={menu === p.id} onOpenChange={(o) => setMenu(o ? p.id : null)}>
        <PopoverTrigger asChild>
          <button type="button" aria-label={t("actionsFor", { symbol: p.symbol })} className="corners-diag corners-diag-edge grid size-9 shrink-0 place-items-center border border-border text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground">
            <MoreHorizontal className="size-4" aria-hidden />
          </button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-56 gap-0 rounded-none border border-border bg-card p-1 shadow-none ring-0">
          <button type="button" disabled={!open(p)} onClick={() => { const m = open(p); setMenu(null); if (m) setOrderFor(m); }} className={item}>
            <ArrowLeftRight className="size-4 shrink-0" aria-hidden /> {t("trade")}
          </button>
          <button type="button" disabled={!open(p)} onClick={() => { setMenu(null); setClosing(p); }} className={item}>
            <LogOut className="size-4 shrink-0" aria-hidden /> {t("closeShare")}
          </button>
          <button type="button" onClick={() => { setMenu(null); setEditing(p); }} className={item}>
            <Target className="size-4 shrink-0" aria-hidden /> {t("slTp")}
          </button>
        </PopoverContent>
      </Popover>
    );
  };

  const positionsList =
    positions.length === 0 ? (
      <EmptyState icon={CandlestickChart} title={t("noOpen")} action={empty.action}>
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
              {netPnl(p) === null ? <span className="text-muted-foreground">{t("na")}</span> : <Signed amount={netPnl(p)!} />}
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                {t("marginAmt", { amount: fmt(p.marginIn, "USD") })} <PctPill pct={netPnl(p) === null ? null : (netPnl(p)! / p.marginIn) * 100} />
              </span>
            </div>
            <span className="flex items-center gap-2 sm:row-span-2">
              {rowMenu(p)}
              <ShareButton disabled={p.unrealizedPnl === null} onClick={() => setCard(perpCard(p, netPnl(p), null, settings.hideBalances))} />
            </span>
            {/* The details on one line, under the name: the whole width of the row on a phone, beside the result on wider screens. Pointing at the row slides it along. */}
            <Marquee onHover className="col-span-3 min-w-0 text-xs leading-relaxed text-muted-foreground sm:col-span-1">
              {fmtSize(p.size)} {p.symbol} · {t("entryAt", { px: fmtPrice(p.entryPx) })} · {t("nowAt", { px: fmtPrice(p.markPx) })} · <span className="text-destructive">{p.liquidationPx === null ? t("liqNone") : t("liqAt", { px: fmtPrice(p.liquidationPx) })}</span>
              {p.stopPx !== null && ` · ${t("slAt", { px: fmtPrice(p.stopPx) })}`}
              {p.trims.map((x) => ` · ${t("tpAt", { px: fmtPrice(x.px), pct: Math.round(x.fraction * 100) })}`).join("")}
              {p.openedAt > 0 && ` · ${t("openedAgo", { ago: ago(p.openedAt, now) })}`}
            </Marquee>
          </li>
        ))}
      </ul>
    );

  const historyList =
    history.length === 0 ? (
      <EmptyState icon={History} title={t("noFinished")}>{t("closedShow")}</EmptyState>
    ) : (
      <ul className="px-4">
        {history.map((h) => (
          <li key={h.id} className={rowClass}>
            <span className="flex min-w-0 flex-wrap items-center gap-2">
              {ticker(h)}
              <SidePill side={h.side} leverage={h.leverage} />
              <Pill tone={h.reason === "liquidated" ? "bad" : "muted"}>{t(REASON[h.reason])}</Pill>
            </span>
            <div className="flex flex-col items-end gap-1 sm:row-span-2">
              <Signed amount={h.pnl} />
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                {h.marginIn > 0 ? (
                  <>
                    {t("marginAmt", { amount: fmt(h.marginIn, "USD") })} <PctPill pct={(h.pnl / h.marginIn) * 100} />
                  </>
                ) : (
                  t("afterFees", { amount: fmt(h.fees, "USD") })
                )}
              </span>
            </div>
            <ShareButton className="sm:row-span-2" disabled={!(h.marginIn > 0)} onClick={() => setCard(perpCard(h, h.pnl, h.closedAt, settings.hideBalances))} />
            <Marquee onHover className="col-span-3 min-w-0 text-xs leading-relaxed text-muted-foreground sm:col-span-1">
              {fmtSize(h.size)} {h.symbol} · {t("fromTo", { from: fmtPrice(h.entryPx), to: fmtPrice(h.exitPx) })}{h.openedAt > 0 && ` · ${t("heldSpan", { span: ago.span(h.openedAt, h.closedAt) })}`} · {t("closedAgo", { ago: ago(h.closedAt, now) })}
            </Marquee>
          </li>
        ))}
      </ul>
    );

  return (
    <>
      <Section
        title={t("trades")}
        icon={ArrowLeftRight}
        action={
          <div role="tablist" aria-label={t("positionsOrHistory")} className="flex items-center border border-border">
            {(["positions", "history"] as const).map((v) => (
              <button key={v} type="button" role="tab" aria-selected={view === v} onClick={() => setView(v)} className={cn("inline-flex h-9 items-center gap-2 px-3 text-sm font-bold transition-colors", view === v ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground")}>
                {v === "positions" ? <Layers className="size-4" aria-hidden /> : <History className="size-4" aria-hidden />}
                {v === "positions" ? t("positions") : t("history")}
              </button>
            ))}
          </div>
        }
      >
        {view === "positions" ? positionsList : historyList}
      </Section>

      {orderFor && markets && <PerpOrderDialog chartHref={paperPerpHref} key={orderFor.name} open onClose={() => setOrderFor(null)} markets={markets} balance={account.balance} act={act} initial={orderFor} positions={account.positions} />}
      {closing && <PerpCloseDialog key={closing.id} position={account.positions.find((x) => x.id === closing.id) ?? closing} onClose={() => setClosing(null)} act={act} />}
      <PnlCardDialog card={card} onClose={() => setCard(null)} />
      {editing && <PerpExitsDialog key={editing.id} position={editing} onClose={() => setEditing(null)} act={act} />}
    </>
  );
}

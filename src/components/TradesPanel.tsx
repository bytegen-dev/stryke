"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowLeftRight, ChevronDown, Ellipsis, Eye, EyeOff, Plus, Search, SlidersHorizontal, X } from "lucide-react";
import { ConnectButton } from "@/components/ConnectButton";
import { EmptyState, GainPill, Pill } from "@/components/kit/kit";
import { PaperSearchDialog } from "@/components/paper/PaperSearch";
import { ScrollRow } from "@/components/kit/ScrollRow";
import { WalletAvatar } from "@/components/kit/WalletAvatar";
import { TradeDialog, type TradeToken } from "@/components/TradeDialog";
import { TransferDialog } from "@/components/TransferDialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { TradesOptions } from "@/components/TradesOptions";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { PnlCardDialog, ShareButton } from "@/components/PnlCardDialog";
import { useMoney, useNativeUsd, useSettings } from "@/components/SettingsProvider";
import { positionCard, type PnlCardData } from "@/lib/pnlCard.ts";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { TokenLogo } from "@/components/TokenLogo";
import { tokenHref } from "@/lib/tokens/href.ts";
import { useDemoBriefs } from "@/components/paper/useDemoBriefs";
import { entryPriceUsd, marketCapAt } from "@/lib/watch/entry.ts";
import { fmtChange, fmtCompactUsd, fmtPrice } from "@/lib/tokens/format.ts";
import type { TokenBrief } from "@/lib/tokens/batch.ts";
import { TradesSkeleton } from "@/components/skeletons";
import { useMe } from "@/components/useMe";
import { useAgo } from "@/components/useAgo";
import { useDragScroll } from "@/lib/dragScroll.ts";
import { shortMint } from "@/lib/format.ts";
import { walletLabel } from "@/lib/watch/name.ts";
import { cn } from "@/lib/utils";
import type { ClosedTrade, HistoryRow } from "@/lib/watch/history.ts";
import type { PositionView } from "@/lib/watch/types.ts";
import type { PublicWatch } from "@/lib/watch/public.ts";
import type { Unit } from "@/lib/cotrader/rules.ts";
import type { ChainId } from "@/lib/chain/chains.ts";
import { enrich, applyPositions, applyClosed, closedKey, hiddenClosedCount, type ClosedRow, deadCount, dustCount, hiddenCount, positionKey, DEFAULT_TRADES_VIEW, parseTradesView, tradesActiveCount, type TradesView } from "@/lib/watch/tradesView.ts";
import { SYNCED_EVENT } from "@/lib/watch/stale.ts";

/** How many trades or positions a list shows at a time. */
const PAGE = 50;

/** The search, sort and filters the person last used on the Trades screen. */
const VIEW_KEY = "replay:trades-view";

/** The foot of a table: how many rows are shown, and, while there are more, the whole bar is the button for the next ten. It sits flush under the table. */
function LoadMore({ shown, total, onMore }: { shown: number; total: number; onMore: () => void }) {
  const t = useTranslations("trades");
  if (total <= PAGE) return null;
  const bar = "cut-br -mt-2 flex h-12 w-full items-center justify-between border border-t-0 px-4 text-sm [--c:9px] [--edge:var(--border)]";
  if (shown >= total) return <p className={cn(bar, "text-muted-foreground")}>{t("allShown", { total })}</p>;
  return (
    <button type="button" onClick={onMore} className={cn(bar, "no-press group text-muted-foreground transition-colors hover:text-foreground hover:[--fill:var(--secondary)]")}>
      <span className="tabular-nums">
        {t("shownOf", { shown, total })}
      </span>
      <span className="inline-flex items-center gap-2 font-bold text-foreground group-hover:text-primary">
        {t("loadMore")} <ChevronDown className="size-4 transition-transform duration-200 group-hover:translate-y-0.5" aria-hidden />
      </span>
    </button>
  );
}

type Wallet = PublicWatch & { history: HistoryRow[]; closed: ClosedTrade[] };

/** The Trades screen: what your watched wallets hold now, and the trades they have finished. A wallet button narrows both to one wallet. */
export function TradesPanel() {
  const t = useTranslations("trades");
  const cm = useTranslations("common");
  const tw = useTranslations("wallets");
  const me = useMe();
  const fmt = useMoney();
  const { settings } = useSettings();
  const [card, setCard] = useState<PnlCardData | null>(null);
  /** The token search opened from "Open a position". */
  const [opening, setOpening] = useState(false);
  const nativeUsd = useNativeUsd();
  const [wallets, setWallets] = useState<Wallet[] | null>(null);
  const [error, setError] = useState(false);
  const [which, setWhich] = useState<string>("all");
  const [tab, setTab] = useState<"positions" | "history">("positions");
  /** How many rows of each list are shown. Fifty to start, fifty more each time "Load more" is pressed; picking another wallet or a filter starts over. */
  const [count, setCount] = useState({ positions: PAGE, history: PAGE });
  const [view, setViewState] = useState<TradesView>(DEFAULT_TRADES_VIEW);
  const [options, setOptions] = useState(false);
  const { signerFor } = useSigningWallet();
  /** The buy or sell dialog, when it is open: which, and the token it started from. */
  const [trade, setTrade] = useState<(TradeToken & { side: "buy" | "sell" }) | null>(null);
  const [transfer, setTransfer] = useState<(TradeToken & { wallet: string }) | null>(null);
  const pick = (id: string) => {
    setWhich(id);
    setCount({ positions: PAGE, history: PAGE });
  };
  const setView = useCallback((next: TradesView) => {
    setViewState(next);
    setCount({ positions: PAGE, history: PAGE });
    try {
      localStorage.setItem(VIEW_KEY, JSON.stringify(next));
    } catch {
      /* not saved; it still applies for now */
    }
  }, []);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/trades", { cache: "no-store" });
      if (!res.ok) return setError(true);
      setWallets(((await res.json()) as { wallets: Wallet[] }).wallets);
      setNow(Math.floor(Date.now() / 1000));
      setError(false);
    } catch {
      setError(true);
    }
  }, []);

  const signedIn = me !== undefined && me !== null;
  useEffect(() => {
    if (!signedIn) return;
    const first = setTimeout(() => void load(), 0);
    const timer = setInterval(() => document.visibilityState === "visible" && void load(), 60_000);
    // The sync on opening the app has finished: read what it stored.
    const synced = () => void load();
    window.addEventListener(SYNCED_EVENT, synced);
    return () => {
      clearTimeout(first);
      clearInterval(timer);
      window.removeEventListener(SYNCED_EVENT, synced);
    };
  }, [signedIn, load]);

  // "/trades?wallet=<id>" (the link on a wallet's card) starts on that wallet.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("wallet");
    if (id) setTimeout(() => setWhich(id), 0);
  }, []);

  // The person's search, sort and filters are kept in this browser, so the list is the way they left it. Coming from the Overview's "Show" (?show=hidden), dead tokens and
  // dust are turned on, and kept on.
  useEffect(() => {
    let view: TradesView | null = null;
    try {
      const saved = localStorage.getItem(VIEW_KEY);
      if (saved) view = parseTradesView(JSON.parse(saved));
    } catch {
      /* private window: the list simply starts plain */
    }
    const showAll = new URLSearchParams(window.location.search).get("show") === "hidden";
    const id = setTimeout(() => {
      if (showAll) setView({ ...(view ?? DEFAULT_TRADES_VIEW), showDead: true, showDust: true });
      else if (view) setViewState(view);
    }, 0);
    return () => clearTimeout(id);
  }, [setView]);

  const shown = useMemo(() => (wallets ?? []).filter((w) => which === "all" || w.id === which), [wallets, which]);
  const chains = useMemo<ChainId[]>(() => [...new Set((wallets ?? []).map((w) => w.chain))], [wallets]);
  const { positions: allPositions, closed: allClosed } = useMemo(() => enrich(shown), [shown]);
  // Names, pictures and market caps are fetched for the rows that are on screen.
  const visible = useMemo(() => [...allPositions.slice(0, count.positions), ...allClosed.slice(0, count.history)].map((r) => ({ mint: r.mint, chain: r.chain })), [allPositions, allClosed, count]);
  const briefs = useDemoBriefs(visible, 0);
  const positions = useMemo(() => applyPositions(allPositions, view, briefs, nativeUsd), [allPositions, view, briefs, nativeUsd]);
  // What the list leaves out by default, said above it with a way to bring it back.
  const hiddenMine = view.showHidden ? 0 : hiddenCount(allPositions, view);
  const hiddenDead = view.showDead ? 0 : deadCount(allPositions, view);
  const hiddenDust = view.showDust ? 0 : dustCount(allPositions, nativeUsd, view);
    const hiddenNote = [hiddenDead > 0 ? t("dead", { count: hiddenDead }) : null, hiddenDust > 0 ? t("dust", { count: hiddenDust }) : null, hiddenMine > 0 ? t("hiddenByYou", { count: hiddenMine }) : null].filter(Boolean).join(", ");
  const targetFor = (p: { mint: string; wallet: string }): TradeToken & { wallet: string } => ({ mint: p.mint, wallet: p.wallet, symbol: briefs[p.mint]?.symbol ?? "", name: briefs[p.mint]?.name ?? "" });
  const actions: ActionProps = {
    connected: (p) => Boolean(p.chain === "solana" && signerFor(p.wallet)),
    onTrade: (p) => setTrade({ ...targetFor(p), side: "buy" }),
    onSell: (p) => setTrade({ ...targetFor(p), side: "sell" }),
    onTransfer: (p) => setTransfer(targetFor(p)),
    cardFor: (p) => positionCard(p, briefs[p.mint], { paper: false, hide: settings.hideBalances }),
    onShare: (p) => setCard(positionCard(p, briefs[p.mint], { paper: false, hide: settings.hideBalances })),
    isHidden: (p) => view.hidden.includes(positionKey(p)),
    onHide: (p) => setView({ ...view, hidden: view.hidden.includes(positionKey(p)) ? view.hidden.filter((k) => k !== positionKey(p)) : [...view.hidden, positionKey(p)] }),
  };
  // After a swap the wallet's history is read again (it takes a few seconds to reach the provider), so the positions follow.
  const afterTrade = () =>
    setTimeout(() => {
      void fetch("/api/watch/check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ utcOffsetMinutes: -new Date().getTimezoneOffset() }) }).finally(() => void load());
    }, 8_000);
  // History is the finished trades, open to close: one row for a position from its first buy to the sell that closed it.
  const history = useMemo(() => applyClosed(allClosed, view, briefs), [allClosed, view, briefs]);
  const hiddenTrades = view.showHidden ? 0 : hiddenClosedCount(allClosed, view);
  const closedActions: ClosedActionProps = {
    connected: (c) => Boolean(c.chain === "solana" && signerFor(c.wallet)),
    onTrade: (c) => setTrade({ ...targetFor(c), side: "buy" }),
    cardFor: (c) => closedCard(c, briefs[c.mint], settings.hideBalances),
    onShare: (c) => setCard(closedCard(c, briefs[c.mint], settings.hideBalances)),
    isHidden: (c) => view.hidden.includes(closedKey(c)),
    onHide: (c) => setView({ ...view, hidden: view.hidden.includes(closedKey(c)) ? view.hidden.filter((k) => k !== closedKey(c)) : [...view.hidden, closedKey(c)] }),
  };

  // The line under the open tab is one bar that slides to the tab that is chosen, and follows it if the tabs change size (their counts do).
  // `ready` is true once the tabs are on the page (they are not while it loads, or when there are no wallets).
  const ready = me !== undefined && me !== null && wallets !== null && wallets.length > 0;
  const tabs = useRef<HTMLDivElement>(null);
  const bar = useRef<HTMLSpanElement>(null);
  const placed = useRef(false);
  useLayoutEffect(() => {
    const place = (animate: boolean) => {
      const list = tabs.current;
      const line = bar.current;
      const open = list?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]');
      if (!list || !line || !open) return;
      line.style.transition = animate ? "" : "none";
      line.style.width = `${open.offsetWidth}px`;
      line.style.transform = `translateX(${open.offsetLeft}px)`;
      line.style.opacity = "1";
    };
    // The first time it just appears under the open tab; after that, choosing a tab slides it.
    place(placed.current);
    placed.current = true;
    const list = tabs.current;
    if (!list) return;
    // The observer reports once as soon as it starts looking; that is not a change, and must not cut the slide short.
    let first = true;
    const watch = new ResizeObserver(() => {
      if (first) first = false;
      else place(false);
    });
    list.querySelectorAll('[role="tab"]').forEach((t) => watch.observe(t));
    return () => watch.disconnect();
  }, [tab, positions.length, history.length, ready]);

  if (me === undefined) return <TradesSkeleton />;
  if (me === null) {
    return (
      <section className="flex max-w-xl flex-col gap-4 border border-border bg-secondary p-5 sm:p-6" aria-label={tw("signIn")}>
        <h2 className="text-lg font-bold">{tw("connectTitle")}</h2>
        <ConnectButton align="start" />
      </section>
    );
  }
  if (error && wallets === null) return <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3.5 py-3 text-sm font-bold">{t("loadFailed")}</p>;
  if (wallets === null) return <TradesSkeleton />;
  if (wallets.length === 0) {
    return (
      <div className="cut-card">
        <EmptyState
          icon={ArrowLeftRight}
          title={t("none")}
          action={
            <Link href="/wallets?add=1" className="cut-btn cut-btn-solid mt-1 inline-flex h-11 items-center gap-2 px-6 text-sm font-bold">
              <Plus className="size-4" aria-hidden /> {tw("add")}
            </Link>
          }
        >
          {t("noneText")}
        </EmptyState>
      </div>
    );
  }

  const tabClass = (active: boolean) => cn("relative -mb-px inline-flex h-11 items-center gap-2 border-b-2 border-transparent px-1 text-sm font-bold transition-colors", active ? "text-foreground" : "text-muted-foreground hover:text-foreground");

  const chip = (active: boolean) => cn("inline-flex h-9 items-center gap-2 border px-3 text-sm font-bold transition-colors", active ? "border-primary bg-primary/10 text-primary" : "border-border text-muted-foreground hover:border-primary/50 hover:text-foreground");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
      <div className="flex h-11 min-w-0 flex-1 items-center border border-border bg-background/40 transition-colors focus-within:border-primary/60 sm:max-w-md">
        <Search className="ml-3 size-4 shrink-0 text-muted-foreground" aria-hidden />
        <Input value={view.query} onChange={(e) => setView({ ...view, query: e.target.value })} placeholder={t("searchPlaceholder")} aria-label={t("searchLabel")} className="h-full min-w-0 flex-1 rounded-none border-0 bg-transparent px-2 text-sm shadow-none focus-visible:ring-0" />
        {view.query && (
          <button type="button" onClick={() => setView({ ...view, query: "" })} aria-label={cm("clearSearch")} className="mr-1 grid size-6 shrink-0 place-items-center text-muted-foreground hover:text-foreground">
            <X className="size-4" aria-hidden />
          </button>
        )}
        <button type="button" onClick={() => setOptions(true)} aria-label={cm("sortFilter")} title={cm("sortFilter")} className="relative grid h-full w-11 shrink-0 place-items-center border-l border-border text-muted-foreground transition-colors hover:text-foreground">
          <SlidersHorizontal className="size-4" aria-hidden />
          {tradesActiveCount(view) > 0 && <span className="absolute right-1 top-1 grid min-w-4 place-items-center bg-primary px-1 text-[10px] font-bold tabular-nums text-primary-foreground">{tradesActiveCount(view)}</span>}
        </button>
      </div>
      </div>

      {wallets.length > 1 && (
        <ScrollRow label={t("wallet")}>
          <button type="button" onClick={() => pick("all")} aria-pressed={which === "all"} className={chip(which === "all")}>
            {t("allWallets")}
          </button>
          {wallets.map((w) => (
            <button key={w.id} type="button" onClick={() => pick(w.id)} aria-pressed={which === w.id} className={chip(which === w.id)} title={w.wallet}>
              <WalletAvatar address={w.wallet} size={18} /> {walletLabel(w)}
            </button>
          ))}
        </ScrollRow>
      )}

      <section className="cut-card flex flex-col gap-2 p-3 sm:p-6">
        <div ref={tabs} role="tablist" aria-label={t("tabs")} className="relative flex items-center gap-6 border-b border-border">
          <span ref={bar} aria-hidden className="pointer-events-none absolute -bottom-px left-0 h-0.5 bg-primary opacity-0 transition-[transform,width] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]" />
          <button type="button" role="tab" aria-selected={tab === "positions"} onClick={() => setTab("positions")} className={tabClass(tab === "positions")}>
            {t("open")} <Pill>{positions.length}</Pill>
          </button>
          <button type="button" role="tab" aria-selected={tab === "history"} onClick={() => setTab("history")} className={tabClass(tab === "history")}>
            {t("history")} <Pill>{history.length}</Pill>
          </button>
        </div>

        {tab === "positions" ? (
          positions.length === 0 ? (
            <EmptyState
              icon={ArrowLeftRight}
              title={t("nothingOpen")}
              action={
                <button type="button" onClick={() => setOpening(true)} className="cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-6 text-sm font-bold whitespace-nowrap">
                  <Search className="size-4" aria-hidden /> {t("openPosition")}
                </button>
              }
            >
              {tradesActiveCount(view) > 0 ? t("noOpenMatch") : (deadCount(allPositions) > 0 || dustCount(allPositions, nativeUsd) > 0) ? t("allHidden") : t("buysShow")}
            </EmptyState>
          ) : (
            <>
              {hiddenNote && (
                <p className="text-sm text-muted-foreground">
                  {t.rich("notShown", {
                    what: hiddenNote,
                    show: (x) => (
                      <button type="button" onClick={() => setView({ ...view, showDead: view.showDead || hiddenDead > 0, showDust: view.showDust || hiddenDust > 0, showHidden: view.showHidden || hiddenMine > 0 })} className="whitespace-nowrap font-bold text-foreground underline underline-offset-4 hover:text-primary">
                        {x}
                      </button>
                    ),
                  })}
                </p>
              )}
              <div className="md:hidden">
                <PositionCards actions={actions} rows={positions.slice(0, count.positions)} slant={positions.length <= PAGE} briefs={briefs} nativeUsd={nativeUsd} now={now} fmt={fmt} several={wallets.length > 1} />
              </div>
              <div className="hidden md:block">
                <PositionsTable actions={actions} rows={positions.slice(0, count.positions)} slant={positions.length <= PAGE} briefs={briefs} nativeUsd={nativeUsd} now={now} fmt={fmt} several={wallets.length > 1} />
              </div>
              <LoadMore shown={Math.min(count.positions, positions.length)} total={positions.length} onMore={() => setCount((c) => ({ ...c, positions: c.positions + PAGE }))} />
            </>
          )
        ) : history.length === 0 ? (
          <EmptyState icon={ArrowLeftRight} title={t("noHistory")}>
            {tradesActiveCount(view) > 0 ? t("noHistoryMatch") : t("historyText")}
          </EmptyState>
        ) : (
          <>
            {hiddenTrades > 0 && (
              <p className="text-sm text-muted-foreground">
                {t.rich("hiddenTrades", { count: hiddenTrades, show: (x) => <button type="button" onClick={() => setView({ ...view, showHidden: true })} className="font-bold text-foreground underline underline-offset-4 hover:text-primary">{x}</button> })}
              </p>
            )}
            <div className="md:hidden">
              <ClosedCards actions={closedActions} rows={history.slice(0, count.history)} slant={history.length <= PAGE} briefs={briefs} nativeUsd={nativeUsd} now={now} fmt={fmt} several={wallets.length > 1} />
            </div>
            <div className="hidden md:block">
              <ClosedTable actions={closedActions} rows={history.slice(0, count.history)} slant={history.length <= PAGE} briefs={briefs} nativeUsd={nativeUsd} now={now} fmt={fmt} several={wallets.length > 1} />
            </div>
          </>
        )}
        {tab === "history" && history.length > 0 && <LoadMore shown={Math.min(count.history, history.length)} total={history.length} onMore={() => setCount((c) => ({ ...c, history: c.history + PAGE }))} />}
      </section>

      {transfer && <TransferDialog key={`${transfer.wallet}-${transfer.mint}`} open onClose={() => setTransfer(null)} onDone={afterTrade} target={transfer} />}
      <PnlCardDialog card={card} onClose={() => setCard(null)} />
      <PaperSearchDialog open={opening} onClose={() => setOpening(false)} live />
      {trade && <TradeDialog key={`${trade.wallet}-${trade.mint}`} open onClose={() => setTrade(null)} onDone={afterTrade} token={trade} startSide={trade.side} solUsd={nativeUsd("SOL")} />}
      <TradesOptions open={options} onClose={() => setOptions(false)} view={view} onChange={setView} chains={chains} positions={allPositions} nativeUsd={nativeUsd} />
    </div>
  );
}


/** The box around a list or table. When nothing sits under it (no "Load more" bar, which has the slanted bottom-right corner), the box takes that corner itself, so the last row ends the way the bar would. */
const boxed = (slant: boolean) => (slant ? "cut-br border [--c:9px] [--edge:var(--border)]" : "border border-border");

/** A bordered table that scrolls sideways when it is wider than the screen, and that a mouse can drag sideways, as in Replay's tables. */
function DragBox({ min, slant, children }: { min: string; slant: boolean; children: React.ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useDragScroll(box, '[data-slot="table-container"]');
  return (
    <div ref={box} className={boxed(slant)}>
      {/* Clipped to the inside of the slanted corner, so the cells' own backgrounds do not cover its edge. */}
      <div className={slant ? "[clip-path:var(--poly-in)]" : undefined}>
        <Table className={min} containerClassName="cursor-grab overflow-x-auto">
          {children}
        </Table>
      </div>
    </div>
  );
}

const head = "sticky top-0 z-10 bg-card text-sm text-muted-foreground shadow-[inset_0_-1px_0_var(--border)]";
const firstHead = cn(head, "left-0 z-20 shadow-[inset_0_-1px_0_var(--border),inset_-1px_0_0_var(--border)]");
const firstCell = "sticky left-0 z-[5] max-w-[9rem] bg-card whitespace-nowrap shadow-[inset_-1px_0_0_var(--border)] sm:max-w-[14rem]";
const lastHead = cn(head, "right-0 z-20 w-12 shadow-[inset_0_-1px_0_var(--border),inset_1px_0_0_var(--border)]");
const lastCell = "sticky right-0 z-[5] w-12 bg-card whitespace-nowrap shadow-[inset_1px_0_0_var(--border)]";
const compact = (n: number) => new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(n);
const Dash = () => <span className="text-muted-foreground">&mdash;</span>;

/** The three dots on a position: sell it, send it somewhere, or hide it from the list. Selling and sending need the position's own wallet connected, and say so when it is not. */
function ActionsMenu({ p, brief, actions }: { p: PosRow; brief: TokenBrief | undefined; actions: ActionProps }) {
  const [open, setOpen] = useState(false);
  const t = useTranslations("trades");
  const cm = useTranslations("common");
  const name = brief?.symbol || shortMint(p.mint);
  const on = actions.connected(p);
  const item = "flex h-9 w-full items-center justify-between gap-3 px-3 text-left text-sm transition-colors hover:bg-secondary disabled:pointer-events-none disabled:opacity-50";
  const run = (f: (p: PosRow) => void) => () => {
    setOpen(false);
    f(p);
  };
  const hidden = actions.isHidden(p);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={t("actionsFor", { name })} className="corners-diag corners-diag-edge grid size-8 place-items-center border border-transparent text-muted-foreground transition-colors hover:border-border hover:text-foreground aria-expanded:border-border aria-expanded:text-foreground">
          <Ellipsis className="size-5" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-40 gap-0 rounded-none border border-border bg-card p-1 shadow-none ring-0">
        <MenuItem onClick={run(actions.onTrade)} disabled={!on || p.value === null} className={cn(item, "font-bold")}>{t("trade")}</MenuItem>
        <MenuItem onClick={run(actions.onSell)} disabled={!on || p.value === null} className={cn(item, "font-bold")}>{cm("sell")}</MenuItem>
        <MenuItem onClick={run(actions.onTransfer)} disabled={!on} className={cn(item, "font-bold")}>{cm("transfer")}</MenuItem>
        <button type="button" onClick={run(actions.onHide)} className={cn(item, "font-bold")}>
          {hidden ? cm("unhide") : cm("hide")} {hidden ? <Eye className="size-4 text-muted-foreground" aria-hidden /> : <EyeOff className="size-4 text-muted-foreground" aria-hidden />}
        </button>
      </PopoverContent>
    </Popover>
  );
}

/** A menu item: a button that is dimmed when it is off. */
function MenuItem({ onClick, disabled, className, children }: { onClick: () => void; disabled: boolean; className: string; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} className={className}>
      {children}
    </button>
  );
}

/** A token as a table cell: its picture, then its ticker (a link to its page) over its name. Without a name or ticker it shows the shortened address. */
function TokenCell({ mint, brief, chain }: { mint: string; brief: TokenBrief | undefined; chain?: string }) {
  const t = useTranslations("trades");
  return (
    <Link href={tokenHref(mint, chain)} title={t("openToken", { name: brief?.symbol || shortMint(mint) })} className="group/token flex min-w-0 items-center gap-2.5">
      <TokenLogo from={[brief]} mint={mint} size={32} />
      <span className="flex min-w-0 flex-col">
        <span className="w-fit font-bold underline-offset-4 group-hover/token:text-primary group-hover/token:underline">{brief?.symbol || shortMint(mint)}</span>
        <span className="truncate text-xs text-muted-foreground">{brief?.name ?? (brief === undefined ? "" : t("noName"))}</span>
      </span>
    </Link>
  );
}

/** A price over the market cap it means, the way a trader reads an entry. */
function PriceCell({ price, mcap }: { price: number | null; mcap: number | null }) {
  if (price === null) return <Dash />;
  return (
    <>
      <span className="block font-bold tabular-nums">{fmtPrice(price)}</span>
      <span className="block text-xs text-muted-foreground tabular-nums">{mcap === null ? "no market cap" : `${fmtCompactUsd(mcap)} mcap`}</span>
    </>
  );
}

type Row = { mint: string };
interface TableProps<T extends Row> {
  rows: T[];
  /** Nothing is under the list, so its last row ends in the slanted corner. */
  slant: boolean;
  briefs: Record<string, TokenBrief>;
  /** The dollar price of a chain's own coin, by unit, once known. Dollars need no price. */
  nativeUsd: (unit: Unit) => number | null;
  now: number;
  fmt: (amount: number, unit: Unit) => string;
}

/** What the wallets hold now: the coin, what each was bought at (price and market cap) against now, how many are held and what they are worth. */
type ActionProps = {
  /** The connected wallet is this position's own (so it can sign for it). */
  connected: (p: PosRow) => boolean;
  /** Opens the trade dialog on Buy; `onSell` opens it on Sell. */
  onTrade: (p: PosRow) => void;
  onSell: (p: PosRow) => void;
  onTransfer: (p: PosRow) => void;
  /** The P&L card for a position, or null when it has no cost or no price to measure a gain by. */
  cardFor: (p: PosRow) => PnlCardData | null;
  onShare: (p: PosRow) => void;
  isHidden: (p: PosRow) => boolean;
  onHide: (p: PosRow) => void;
};
type PosRow = PositionView & { unit: Unit; wallet: string; walletName: string; chain: ChainId };

function PositionsTable({ rows, slant, briefs, nativeUsd, now, fmt, several, actions }: TableProps<PosRow> & { several: boolean; actions: ActionProps }) {
  const ago = useAgo();
  const t = useTranslations("trades");
  return (
    <DragBox min="min-w-[1000px]" slant={slant}>
        <TableHeader className="bg-card">
          <TableRow className="hover:bg-transparent">
            <TableHead className={firstHead}>{t("token")}</TableHead>
            <TableHead className={cn(head, "text-right")}>{t("avgEntry")}</TableHead>
            <TableHead className={cn(head, "text-right")}>{t("now")}</TableHead>
            <TableHead className={cn(head, "text-right")}>{t("held")}</TableHead>
            <TableHead className={cn(head, "text-right")}>24h</TableHead>
            <TableHead className={cn(head, "text-right")}>{t("liquidity")}</TableHead>
            <TableHead className={cn(head, "text-right")}>{t("value")}</TableHead>
            <TableHead className={cn(head, "text-right")}>{t("pnl")}</TableHead>
            {several && <TableHead className={head}>{t("wallet")}</TableHead>}
            <TableHead className={cn(head, "text-right")}>{t("opened")}</TableHead>
            <TableHead className={lastHead}><span className="sr-only">{t("actions")}</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((p) => {
            const brief = briefs[p.mint];
            const entry = entryPriceUsd(p.cost, p.tokens, nativeUsd(p.unit));
            return (
              <TableRow key={`${p.wallet}-${p.mint}`} className="align-top odd:bg-muted/40 hover:bg-muted/60">
                <TableCell className={firstCell}>
                  <TokenCell mint={p.mint} brief={brief} chain={p.chain} />
                </TableCell>
                <TableCell className="text-right whitespace-nowrap">{p.free ? <span className="text-muted-foreground">{t("receivedFree")}</span> : <PriceCell price={entry} mcap={marketCapAt(entry, brief)} />}</TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  <PriceCell price={brief?.priceUsd ?? null} mcap={brief?.marketCap ?? null} />
                </TableCell>
                <TableCell className="text-right whitespace-nowrap tabular-nums">{compact(p.tokens)}</TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  {brief?.change24h == null ? <Dash /> : <span className={cn("font-bold tabular-nums", brief.change24h >= 0 ? "text-primary" : "text-destructive")}>{fmtChange(brief.change24h)}</span>}
                </TableCell>
                <TableCell className="text-right whitespace-nowrap tabular-nums">{brief ? fmtCompactUsd(brief.liquidityUsd) : <Dash />}</TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  {p.value === null ? <span className="text-muted-foreground">{t("deadTag")}</span> : <span className="block font-bold tabular-nums">{fmt(p.value, p.unit)}</span>}
                  {!p.free && <span className="block text-xs text-muted-foreground tabular-nums">cost {fmt(p.cost, p.unit)}</span>}
                </TableCell>
                <TableCell className="text-right whitespace-nowrap">{p.free ? <Pill>{t("free")}</Pill> : p.gainPct !== null ? <GainPill pct={p.gainPct} /> : <Dash />}</TableCell>
                {several && <TableCell className="whitespace-nowrap text-muted-foreground">{p.walletName}</TableCell>}
                <TableCell className="text-right whitespace-nowrap tabular-nums text-muted-foreground">{ago(p.openedAt, now)}</TableCell>
                <TableCell className={lastCell}>
                  <span className="flex items-center justify-end gap-2">
                    <ActionsMenu p={p} brief={brief} actions={actions} />
                    <ShareButton className="size-8" disabled={!actions.cardFor(p)} onClick={() => actions.onShare(p)} />
                  </span>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </DragBox>
  );
}

/** Every buy, sell and free receive: the coin, what it was, the price and market cap it happened at, the amount, and for a sell what it made. */
/** How long a trade was held, in words ("3d", "5h"). */

type ClosedActionProps = {
  /** The connected wallet is this trade's own (so it can sign for it). */
  connected: (c: ClosedRow) => boolean;
  onTrade: (c: ClosedRow) => void;
  /** The P&L card for a trade, or null when nothing was invested to measure a gain from. */
  cardFor: (c: ClosedRow) => PnlCardData | null;
  onShare: (c: ClosedRow) => void;
  isHidden: (c: ClosedRow) => boolean;
  onHide: (c: ClosedRow) => void;
};

/** The P&L card for a finished trade, or null when nothing was invested (the tokens arrived free). */
function closedCard(c: ClosedRow, brief: TokenBrief | undefined, hide: boolean): PnlCardData | null {
  if (c.pct === null || !Number.isFinite(c.pct)) return null;
  return { symbol: brief?.symbol || c.mint.slice(0, 4), name: brief?.name || "", mint: c.mint, logo: brief?.logo ?? null, kind: "closed", paper: false, pct: c.pct, put: hide ? null : c.invested, worth: hide ? null : c.received, unit: c.unit, openedAt: c.openedAt, closedAt: c.closedAt, doodle: c.chain };
}

/** The three dots on a finished trade: trade the token again, share its P&L card, or hide it from the list. */
function ClosedMenu({ c, brief, actions }: { c: ClosedRow; brief: TokenBrief | undefined; actions: ClosedActionProps }) {
  const t = useTranslations("trades");
  const cm = useTranslations("common");
  const [open, setOpen] = useState(false);
  const name = brief?.symbol || shortMint(c.mint);
  const on = actions.connected(c);
  const item = "flex h-9 w-full items-center justify-between gap-3 px-3 text-left text-sm font-bold transition-colors hover:bg-secondary disabled:pointer-events-none disabled:opacity-50";
  const run = (f: (c: ClosedRow) => void) => () => {
    setOpen(false);
    f(c);
  };
  const hidden = actions.isHidden(c);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={t("actionsFor", { name })} className="corners-diag corners-diag-edge grid size-8 place-items-center border border-transparent text-muted-foreground transition-colors hover:border-border hover:text-foreground aria-expanded:border-border aria-expanded:text-foreground">
          <Ellipsis className="size-5" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-44 gap-0 rounded-none border border-border bg-card p-1 shadow-none ring-0">
        <MenuItem onClick={run(actions.onTrade)} disabled={!on} className={item}>{t("trade")}</MenuItem>
        <button type="button" onClick={run(actions.onHide)} className={item}>
          {hidden ? cm("unhide") : cm("hide")} {hidden ? <Eye className="size-4 text-muted-foreground" aria-hidden /> : <EyeOff className="size-4 text-muted-foreground" aria-hidden />}
        </button>
      </PopoverContent>
    </Popover>
  );
}

/** What the wallets have finished: each trade from its first buy to the sell that closed it: what went in, what came out, what it made, and how long it was held. */
function ClosedTable({ rows, slant, briefs, now, fmt, several, actions }: TableProps<ClosedRow> & { several: boolean; actions: ClosedActionProps }) {
  const ago = useAgo();
  const t = useTranslations("trades");
  return (
    <DragBox min="min-w-[860px]" slant={slant}>
        <TableHeader className="bg-card">
          <TableRow className="hover:bg-transparent">
            <TableHead className={firstHead}>{t("token")}</TableHead>
            <TableHead className={cn(head, "text-right")}>{t("invested")}</TableHead>
            <TableHead className={cn(head, "text-right")}>{t("received")}</TableHead>
            <TableHead className={cn(head, "text-right")}>{t("pnl")}</TableHead>
            <TableHead className={cn(head, "text-right")}>{t("held")}</TableHead>
            {several && <TableHead className={head}>{t("wallet")}</TableHead>}
            <TableHead className={cn(head, "text-right")}>{t("closed")}</TableHead>
            <TableHead className={lastHead}><span className="sr-only">{t("actions")}</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((c) => {
            const brief = briefs[c.mint];
            return (
              <TableRow key={closedKey(c)} className={cn("align-top odd:bg-muted/40 hover:bg-muted/60", actions.isHidden(c) && "opacity-60")}>
                <TableCell className={firstCell}>
                  <TokenCell mint={c.mint} brief={brief} chain={c.chain} />
                </TableCell>
                <TableCell className="text-right whitespace-nowrap tabular-nums">{c.invested > 0 ? fmt(c.invested, c.unit) : <span className="text-muted-foreground">{t("free")}</span>}</TableCell>
                <TableCell className="text-right whitespace-nowrap font-bold tabular-nums">{fmt(c.received, c.unit)}</TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  {c.pct !== null ? <GainPill pct={c.pct} /> : <Dash />}
                  <span className={cn("block text-xs tabular-nums", c.result >= 0 ? "text-primary" : "text-destructive")}>{c.result >= 0 ? "+" : "\u2212"}{fmt(Math.abs(c.result), c.unit)}</span>
                </TableCell>
                <TableCell className="text-right whitespace-nowrap tabular-nums text-muted-foreground">{ago.span(c.openedAt, c.closedAt)}</TableCell>
                {several && <TableCell className="whitespace-nowrap text-muted-foreground">{c.walletName}</TableCell>}
                <TableCell className="text-right whitespace-nowrap tabular-nums text-muted-foreground">{ago(c.closedAt, now)}</TableCell>
                <TableCell className={lastCell}>
                  <span className="flex items-center justify-end gap-2">
                    <ClosedMenu c={c} brief={brief} actions={actions} />
                    <ShareButton className="size-8" disabled={!actions.cardFor(c)} onClick={() => actions.onShare(c)} />
                  </span>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </DragBox>
  );
}

/** On a phone the table is a list of compact rows instead: the token and what it is worth on top, the entry and how long ago underneath. Nothing has to scroll sideways. */
function PositionCards({ rows, slant, briefs, nativeUsd, now, fmt, several, actions }: TableProps<PosRow> & { several: boolean; actions: ActionProps }) {
  const ago = useAgo();
  const t = useTranslations("trades");
  return (
    <ul className={boxed(slant)}>
      {rows.map((p) => {
        const brief = briefs[p.mint];
        const entry = entryPriceUsd(p.cost, p.tokens, nativeUsd(p.unit));
        const mcap = marketCapAt(entry, brief);
        return (
          <li key={`${p.wallet}-${p.mint}`} className="flex flex-col gap-2 border-b border-border/60 p-3 last:border-b-0">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <TokenCell mint={p.mint} brief={brief} chain={p.chain} />
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                {p.value === null ? <span className="text-sm text-muted-foreground">{t("deadTag")}</span> : <span className="font-bold tabular-nums">{fmt(p.value, p.unit)}</span>}
                {p.free ? <Pill>{t("free")}</Pill> : p.gainPct !== null && <GainPill pct={p.gainPct} />}
              </div>
              <span className="flex items-center justify-end gap-2">
                    <ActionsMenu p={p} brief={brief} actions={actions} />
                    <ShareButton className="size-8" disabled={!actions.cardFor(p)} onClick={() => actions.onShare(p)} />
                  </span>
            </div>
            <p className="truncate text-xs text-muted-foreground">
              {[p.free ? t("receivedFree") : t("entryAt", { price: entry === null ? "n/a" : fmtPrice(entry) }), !p.free && mcap !== null ? t("mcapOf", { mcap: fmtCompactUsd(mcap) }) : null, t("heldCount", { count: compact(p.tokens) }), t("openedWhen", { when: ago(p.openedAt, now) })].filter(Boolean).join(" \u00b7 ")}
              {several && <> &middot; {p.walletName}</>}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

function ClosedCards({ rows, slant, briefs, now, fmt, several, actions }: TableProps<ClosedRow> & { several: boolean; actions: ClosedActionProps }) {
  const ago = useAgo();
  const t = useTranslations("trades");
  return (
    <ul className={boxed(slant)}>
      {rows.map((c) => {
        const brief = briefs[c.mint];
        return (
          <li key={closedKey(c)} className={cn("flex flex-col gap-2 border-b border-border/60 p-3 last:border-b-0", actions.isHidden(c) && "opacity-60")}>
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <TokenCell mint={c.mint} brief={brief} chain={c.chain} />
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <span className="font-bold tabular-nums">{fmt(c.received, c.unit)}</span>
                {c.pct !== null ? <GainPill pct={c.pct} /> : <Pill>{t("free")}</Pill>}
              </div>
              <span className="flex items-center justify-end gap-2">
                    <ClosedMenu c={c} brief={brief} actions={actions} />
                    <ShareButton className="size-8" disabled={!actions.cardFor(c)} onClick={() => actions.onShare(c)} />
                  </span>
            </div>
            <p className="truncate text-xs text-muted-foreground">
              {[c.invested > 0 ? t("investedAmt", { amount: fmt(c.invested, c.unit) }) : t("receivedFree"), t("heldFor", { time: ago.span(c.openedAt, c.closedAt) }), t("closedWhen", { when: ago(c.closedAt, now) })].join(" \u00b7 ")}
              {several && <> &middot; {c.walletName}</>}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

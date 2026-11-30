"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, ChevronDown, Ellipsis, Eye, EyeOff, Gift, Plus, Search, SlidersHorizontal, X } from "lucide-react";
import { ConnectButton } from "@/components/ConnectButton";
import { EmptyState, GainPill, Pill } from "@/components/kit/kit";
import { ScrollRow } from "@/components/kit/ScrollRow";
import { WalletAvatar } from "@/components/kit/WalletAvatar";
import { TradeDialog, type Sellable } from "@/components/TradeDialog";
import { TransferDialog } from "@/components/TransferDialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { TradesOptions } from "@/components/TradesOptions";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { useMoney, useNativeUsd } from "@/components/SettingsProvider";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Input } from "@/components/ui/input";
import { TokenLogo } from "@/components/TokenLogo";
import { useTokenBriefs } from "@/components/useTokenBriefs";
import { entryPriceUsd, marketCapAt } from "@/lib/watch/entry.ts";
import { fmtChange, fmtCompactUsd, fmtPrice } from "@/lib/tokens/format.ts";
import { venues } from "@/lib/tokens/venues.ts";
import type { TokenBrief } from "@/lib/tokens/batch.ts";
import { TradesSkeleton } from "@/components/skeletons";
import { useMe } from "@/components/useMe";
import { ago } from "@/lib/ago.ts";
import { useDragScroll } from "@/lib/dragScroll.ts";
import { shortMint } from "@/lib/format.ts";
import { walletLabel } from "@/lib/watch/name.ts";
import { cn } from "@/lib/utils";
import type { HistoryRow } from "@/lib/watch/history.ts";
import type { PositionView } from "@/lib/watch/types.ts";
import type { PublicWatch } from "@/lib/watch/public.ts";
import type { Unit } from "@/lib/cotrader/rules.ts";
import type { ChainId } from "@/lib/chain/chains.ts";
import type { Side } from "@/lib/wallet/swap.ts";
import { enrich, applyPositions, applyHistory, deadCount, dustCount, hiddenCount, positionKey, DEFAULT_TRADES_VIEW, parseTradesView, tradesActiveCount, type TradesView } from "@/lib/watch/tradesView.ts";

/** How many trades or positions a list shows at a time. */
const PAGE = 50;

/** The search, sort and filters the person last used on the Trades screen. */
const VIEW_KEY = "replay:trades-view";

/** The foot of a table: how many rows are shown, and, while there are more, the whole bar is the button for the next ten. It sits flush under the table. */
function LoadMore({ shown, total, onMore }: { shown: number; total: number; onMore: () => void }) {
  if (total <= PAGE) return null;
  const bar = "cut-bl -mt-2 flex h-12 w-full items-center justify-between border border-t-0 px-4 text-sm [--c:9px] [--edge:var(--border)]";
  if (shown >= total) return <p className={cn(bar, "text-muted-foreground")}>All {total} shown</p>;
  return (
    <button type="button" onClick={onMore} className={cn(bar, "no-press group text-muted-foreground transition-colors hover:text-foreground hover:[--fill:var(--secondary)]")}>
      <span className="tabular-nums">
        {shown} of {total}
      </span>
      <span className="inline-flex items-center gap-2 font-bold text-foreground group-hover:text-primary">
        Load more <ChevronDown className="size-4 transition-transform duration-200 group-hover:translate-y-0.5" aria-hidden />
      </span>
    </button>
  );
}

type Wallet = PublicWatch & { history: HistoryRow[] };

const KIND = {
  buy: { label: "Bought", Icon: ArrowDownLeft },
  sell: { label: "Sold", Icon: ArrowUpRight },
  received: { label: "Received", Icon: Gift },
} as const;

/** The Trades screen: what your watched wallets hold now, and every buy and sell they have made. A wallet button narrows both to one wallet. */
export function TradesPanel() {
  const me = useMe();
  const fmt = useMoney();
  const nativeUsd = useNativeUsd();
  const [wallets, setWallets] = useState<Wallet[] | null>(null);
  const [error, setError] = useState(false);
  const [which, setWhich] = useState<string>("all");
  const [tab, setTab] = useState<"positions" | "history">("positions");
  /** How many rows of each list are shown. Fifty to start, fifty more each time "Load more" is pressed; picking another wallet or a filter starts over. */
  const [count, setCount] = useState({ positions: PAGE, history: PAGE });
  const [view, setViewState] = useState<TradesView>(DEFAULT_TRADES_VIEW);
  const [options, setOptions] = useState(false);
  const { signer } = useSigningWallet();
  /** The buy or sell dialog, when it is open: which, and the token it started from. */
  const [trade, setTrade] = useState<{ side: Side; target: Sellable | null } | null>(null);
  const [transfer, setTransfer] = useState<Sellable | null>(null);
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
    return () => {
      clearTimeout(first);
      clearInterval(timer);
    };
  }, [signedIn, load]);

  // "/trades?wallet=<id>" (the link on a wallet's card) starts on that wallet.
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("wallet");
    if (id) setTimeout(() => setWhich(id), 0);
  }, []);

  // The person's search, sort and filters are kept in this browser, so the list is the way they left it.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(VIEW_KEY);
      if (saved) setTimeout(() => setViewState(parseTradesView(JSON.parse(saved))), 0);
    } catch {
      /* private window: the list simply starts plain */
    }
  }, []);

  const shown = useMemo(() => (wallets ?? []).filter((w) => which === "all" || w.id === which), [wallets, which]);
  const chains = useMemo<ChainId[]>(() => [...new Set((wallets ?? []).map((w) => w.chain))], [wallets]);
  const { positions: allPositions, history: allHistory } = useMemo(() => enrich(shown), [shown]);
  // Names, pictures and market caps are fetched for the rows that are on screen.
  const visible = useMemo(() => [...allPositions.slice(0, count.positions).map((p) => p.mint), ...allHistory.slice(0, count.history).map((h) => h.mint)], [allPositions, allHistory, count]);
  const briefs = useTokenBriefs(visible);
  const positions = useMemo(() => applyPositions(allPositions, view, briefs, nativeUsd), [allPositions, view, briefs, nativeUsd]);
  // What the list leaves out by default, said above it with a way to bring it back.
  const hiddenMine = view.showHidden ? 0 : hiddenCount(allPositions, view);
  const hiddenDead = view.showDead ? 0 : deadCount(allPositions, view);
  const hiddenDust = view.showDust ? 0 : dustCount(allPositions, nativeUsd, view);
    const hiddenNote = [hiddenDead > 0 ? `${hiddenDead} dead token${hiddenDead === 1 ? "" : "s"}` : null, hiddenDust > 0 ? `${hiddenDust} dust position${hiddenDust === 1 ? "" : "s"}` : null, hiddenMine > 0 ? `${hiddenMine} hidden by you` : null].filter(Boolean).join(", ");
  // What can be sold from here: priced Solana positions. A row is sold from the wallet that holds it, so the Sell button shows only when that wallet is the one connected.
  const sellable = useMemo<Sellable[]>(() => allPositions.filter((p) => p.chain === "solana" && p.value !== null).map((p) => ({ mint: p.mint, wallet: p.wallet, symbol: briefs[p.mint]?.symbol ?? "", name: briefs[p.mint]?.name ?? "", logo: briefs[p.mint]?.logo ?? null })), [allPositions, briefs]);
  const targetFor = (p: { mint: string; wallet: string }): Sellable => ({ mint: p.mint, wallet: p.wallet, symbol: briefs[p.mint]?.symbol ?? "", name: briefs[p.mint]?.name ?? "", logo: briefs[p.mint]?.logo ?? null });
  const actions: ActionProps = {
    connected: (p) => Boolean(signer && p.chain === "solana" && signer.address === p.wallet),
    onSell: (p) => setTrade({ side: "sell", target: targetFor(p) }),
    onTransfer: (p) => setTransfer(targetFor(p)),
    isHidden: (p) => view.hidden.includes(positionKey(p)),
    onHide: (p) => setView({ ...view, hidden: view.hidden.includes(positionKey(p)) ? view.hidden.filter((k) => k !== positionKey(p)) : [...view.hidden, positionKey(p)] }),
  };
  // After a swap the wallet's history is read again (it takes a few seconds to reach the provider), so the positions follow.
  const afterTrade = () =>
    setTimeout(() => {
      void fetch("/api/watch/check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ utcOffsetMinutes: -new Date().getTimezoneOffset() }) }).finally(() => void load());
    }, 8_000);
  const history = useMemo(() => applyHistory(allHistory, view, briefs), [allHistory, view, briefs]);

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
      <section className="flex max-w-xl flex-col gap-4 border border-border bg-secondary p-5 sm:p-6" aria-label="Sign in">
        <h2 className="text-lg font-bold">Connect your wallet to start</h2>
        <ConnectButton align="start" />
      </section>
    );
  }
  if (error && wallets === null) return <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3.5 py-3 text-sm font-bold">Couldn&apos;t load your trades. Check your connection and try again.</p>;
  if (wallets === null) return <TradesSkeleton />;
  if (wallets.length === 0) {
    return (
      <div className="cut-card">
        <EmptyState
          icon={ArrowLeftRight}
          title="No trades yet"
          action={
            <Link href="/wallets?add=1" className="cut-btn cut-btn-solid mt-1 inline-flex h-11 items-center gap-2 px-6 text-sm font-bold">
              <Plus className="size-4" aria-hidden /> Add a wallet
            </Link>
          }
        >
          Add a wallet and its positions and trades show up here.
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
        <Input value={view.query} onChange={(e) => setView({ ...view, query: e.target.value })} placeholder="Search by token" aria-label="Search tokens" className="h-full min-w-0 flex-1 rounded-none border-0 bg-transparent px-2 text-sm shadow-none focus-visible:ring-0" />
        {view.query && (
          <button type="button" onClick={() => setView({ ...view, query: "" })} aria-label="Clear the search" className="mr-1 grid size-6 shrink-0 place-items-center text-muted-foreground hover:text-foreground">
            <X className="size-4" aria-hidden />
          </button>
        )}
        <button type="button" onClick={() => setOptions(true)} aria-label="Sort and filter" title="Sort and filter" className="relative grid h-full w-11 shrink-0 place-items-center border-l border-border text-muted-foreground transition-colors hover:text-foreground">
          <SlidersHorizontal className="size-4" aria-hidden />
          {tradesActiveCount(view) > 0 && <span className="absolute right-1 top-1 grid min-w-4 place-items-center bg-primary px-1 text-[10px] font-bold tabular-nums text-primary-foreground">{tradesActiveCount(view)}</span>}
        </button>
      </div>
      {/* Buying and selling are done from the wallet the person connects to sign, and approved there. */}
      <div className="flex items-center gap-2">
        <button type="button" onClick={() => setTrade({ side: "buy", target: null })} className="cut-btn cut-btn-solid inline-flex h-11 items-center px-5 text-sm font-bold">
          Buy
        </button>
        <button type="button" onClick={() => setTrade({ side: "sell", target: null })} className="cut-btn inline-flex h-11 items-center px-5 text-sm font-bold">
          Sell
        </button>
      </div>
      </div>

      {wallets.length > 1 && (
        <ScrollRow label="Wallet">
          <button type="button" onClick={() => pick("all")} aria-pressed={which === "all"} className={chip(which === "all")}>
            All wallets
          </button>
          {wallets.map((w) => (
            <button key={w.id} type="button" onClick={() => pick(w.id)} aria-pressed={which === w.id} className={chip(which === w.id)} title={w.wallet}>
              <WalletAvatar address={w.wallet} size={18} /> {walletLabel(w)}
            </button>
          ))}
        </ScrollRow>
      )}

      <section className="cut-card flex flex-col gap-2 p-3 sm:p-6">
        <div ref={tabs} role="tablist" aria-label="Trades" className="relative flex items-center gap-6 border-b border-border">
          <span ref={bar} aria-hidden className="pointer-events-none absolute -bottom-px left-0 h-0.5 bg-primary opacity-0 transition-[transform,width] duration-300 ease-[cubic-bezier(0.16,1,0.3,1)]" />
          <button type="button" role="tab" aria-selected={tab === "positions"} onClick={() => setTab("positions")} className={tabClass(tab === "positions")}>
            Open positions <Pill>{positions.length}</Pill>
          </button>
          <button type="button" role="tab" aria-selected={tab === "history"} onClick={() => setTab("history")} className={tabClass(tab === "history")}>
            History <Pill>{history.length}</Pill>
          </button>
        </div>

        {tab === "positions" ? (
          positions.length === 0 ? (
            <EmptyState icon={ArrowLeftRight} title="Nothing open">
              {tradesActiveCount(view) > 0 ? "No open positions match your search or filters. Try a different token or clear them." : (deadCount(allPositions) > 0 || dustCount(allPositions, nativeUsd) > 0) ? `Every open position here is a dead token (no recent price) or dust (under half a dollar), and those are hidden. Turn them on under Sort and filter to see them.` : "When a watched wallet buys a token it shows up here."}
            </EmptyState>
          ) : (
            <>
              {hiddenNote && (
                <p className="text-sm text-muted-foreground">
                  Not shown: {hiddenNote}.{" "}
                  <button type="button" onClick={() => setView({ ...view, showDead: view.showDead || hiddenDead > 0, showDust: view.showDust || hiddenDust > 0, showHidden: view.showHidden || hiddenMine > 0 })} className="font-bold text-foreground underline underline-offset-4 hover:text-primary">
                    Show them
                  </button>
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
          <EmptyState icon={ArrowLeftRight} title="No trades read yet">
            {tradesActiveCount(view) > 0 ? "No trades match your search or chain filter. Try a different token or clear them." : "Buys and sells from your wallets are listed here once they are read."}
          </EmptyState>
        ) : (
          <>
            <div className="md:hidden">
              <HistoryCards rows={history.slice(0, count.history)} slant={history.length <= PAGE} briefs={briefs} nativeUsd={nativeUsd} now={now} fmt={fmt} several={wallets.length > 1} />
            </div>
            <div className="hidden md:block">
              <HistoryTable rows={history.slice(0, count.history)} slant={history.length <= PAGE} briefs={briefs} nativeUsd={nativeUsd} now={now} fmt={fmt} several={wallets.length > 1} />
            </div>
          </>
        )}
        {tab === "history" && history.length > 0 && <LoadMore shown={Math.min(count.history, history.length)} total={history.length} onMore={() => setCount((c) => ({ ...c, history: c.history + PAGE }))} />}
      </section>

      {transfer && <TransferDialog key={`${transfer.wallet}-${transfer.mint}`} open onClose={() => setTransfer(null)} onDone={afterTrade} target={transfer} />}
      {trade && <TradeDialog key={`${trade.side}-${trade.target?.mint ?? ""}`} side={trade.side} open onClose={() => setTrade(null)} onDone={afterTrade} target={trade.target} sellable={sellable} solUsd={nativeUsd("SOL")} />}
      <TradesOptions open={options} onClose={() => setOptions(false)} view={view} onChange={setView} chains={chains} positions={allPositions} nativeUsd={nativeUsd} />
    </div>
  );
}


/** The box around a list or table. When nothing sits under it (no "Load more" bar, which has the slanted bottom-left corner), the box takes that corner itself, so the last row ends the way the bar would. */
const boxed = (slant: boolean) => (slant ? "cut-bl border [--c:9px] [--edge:var(--border)]" : "border border-border");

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
  const name = brief?.symbol || shortMint(p.mint);
  const on = actions.connected(p);
  const why = (needsPrice: boolean) => (p.chain !== "solana" ? "Solana wallets only" : needsPrice && p.value === null ? "No price, so it can't be sold here" : "Connect this wallet to use it");
  const item = "flex h-10 w-full items-center justify-between gap-3 px-3 text-left text-sm transition-colors hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent";
  const run = (f: (p: PosRow) => void) => () => {
    setOpen(false);
    f(p);
  };
  const hidden = actions.isHidden(p);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-label={`Actions for ${name}`} className="grid size-8 place-items-center border border-transparent text-muted-foreground transition-colors hover:border-border hover:text-foreground aria-expanded:border-border aria-expanded:text-foreground">
          <Ellipsis className="size-5" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-56 gap-0 rounded-none border border-border bg-card p-1 shadow-none ring-0">
        <button type="button" onClick={run(actions.onSell)} disabled={!on || p.value === null} title={on && p.value !== null ? undefined : why(true)} className={cn(item, "font-bold text-destructive")}>
          Sell {on && p.value !== null ? null : <span className="text-xs font-normal text-muted-foreground">{why(true)}</span>}
        </button>
        <button type="button" onClick={run(actions.onTransfer)} disabled={!on} title={on ? undefined : why(false)} className={cn(item, "font-bold")}>
          Transfer {on ? null : <span className="text-xs font-normal text-muted-foreground">{why(false)}</span>}
        </button>
        <button type="button" onClick={run(actions.onHide)} className={cn(item, "font-bold")}>
          {hidden ? "Unhide" : "Hide"} {hidden ? <Eye className="size-4 text-muted-foreground" aria-hidden /> : <EyeOff className="size-4 text-muted-foreground" aria-hidden />}
        </button>
      </PopoverContent>
    </Popover>
  );
}

/** A token as a table cell: its picture, then its ticker (a link to its page) over its name. Without a name or ticker it shows the shortened address. */
function TokenCell({ mint, brief }: { mint: string; brief: TokenBrief | undefined }) {
  return (
    <Link href={`/token/${mint}`} title={`Open ${brief?.symbol || shortMint(mint)}`} className="group/token flex min-w-0 items-center gap-2.5">
      <TokenLogo logo={brief?.logo ?? null} alt={brief?.altLogos} mint={mint} size={32} />
      <span className="flex min-w-0 flex-col">
        <span className="w-fit font-bold underline-offset-4 group-hover/token:text-primary group-hover/token:underline">{brief?.symbol || shortMint(mint)}</span>
        <span className="truncate text-xs text-muted-foreground">{brief?.name ?? (brief === undefined ? "" : "No name found")}</span>
      </span>
    </Link>
  );
}

/** The trade sites as small round logos, one link each. */
function TradeLinks({ mint, pool }: { mint: string; pool: string | null | undefined }) {
  return (
    <span className="flex items-center gap-1.5">
      {venues(mint, pool).map((v) => (
        <a key={v.label} href={v.url} target="_blank" rel="noopener noreferrer" title={`Trade on ${v.label}`} aria-label={`Trade on ${v.label} (opens in a new tab)`} className="grid size-7 shrink-0 place-items-center transition-transform hover:scale-110">
          {/* eslint-disable-next-line @next/next/no-img-element -- a small fixed icon from /public, nothing for the image optimiser to do */}
          <img src={v.logo} alt="" width={24} height={24} className="size-6 rounded-full border border-border object-cover" />
        </a>
      ))}
    </span>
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
  onSell: (p: PosRow) => void;
  onTransfer: (p: PosRow) => void;
  isHidden: (p: PosRow) => boolean;
  onHide: (p: PosRow) => void;
};
type PosRow = PositionView & { unit: Unit; wallet: string; walletName: string; chain: ChainId };

function PositionsTable({ rows, slant, briefs, nativeUsd, now, fmt, several, actions }: TableProps<PosRow> & { several: boolean; actions: ActionProps }) {
  return (
    <DragBox min="min-w-[1000px]" slant={slant}>
        <TableHeader className="bg-card">
          <TableRow className="hover:bg-transparent">
            <TableHead className={firstHead}>Token</TableHead>
            <TableHead className={cn(head, "text-right")}>Avg entry</TableHead>
            <TableHead className={cn(head, "text-right")}>Now</TableHead>
            <TableHead className={cn(head, "text-right")}>Held</TableHead>
            <TableHead className={cn(head, "text-right")}>24h</TableHead>
            <TableHead className={cn(head, "text-right")}>Liquidity</TableHead>
            <TableHead className={cn(head, "text-right")}>Value</TableHead>
            <TableHead className={cn(head, "text-right")}>P&amp;L</TableHead>
            {several && <TableHead className={head}>Wallet</TableHead>}
            <TableHead className={cn(head, "text-right")}>Opened</TableHead>
            <TableHead className={head}>Trade</TableHead>
            <TableHead className={lastHead}><span className="sr-only">Actions</span></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((p) => {
            const brief = briefs[p.mint];
            const entry = entryPriceUsd(p.cost, p.tokens, nativeUsd(p.unit));
            return (
              <TableRow key={`${p.wallet}-${p.mint}`} className="align-top odd:bg-muted/40 hover:bg-muted/60">
                <TableCell className={firstCell}>
                  <TokenCell mint={p.mint} brief={brief} />
                </TableCell>
                <TableCell className="text-right whitespace-nowrap">{p.free ? <span className="text-muted-foreground">Received free</span> : <PriceCell price={entry} mcap={marketCapAt(entry, brief)} />}</TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  <PriceCell price={brief?.priceUsd ?? null} mcap={brief?.marketCap ?? null} />
                </TableCell>
                <TableCell className="text-right whitespace-nowrap tabular-nums">{compact(p.tokens)}</TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  {brief?.change24h == null ? <Dash /> : <span className={cn("font-bold tabular-nums", brief.change24h >= 0 ? "text-primary" : "text-destructive")}>{fmtChange(brief.change24h)}</span>}
                </TableCell>
                <TableCell className="text-right whitespace-nowrap tabular-nums">{brief ? fmtCompactUsd(brief.liquidityUsd) : <Dash />}</TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  {p.value === null ? <span className="text-muted-foreground">Dead</span> : <span className="block font-bold tabular-nums">{fmt(p.value, p.unit)}</span>}
                  {!p.free && <span className="block text-xs text-muted-foreground tabular-nums">cost {fmt(p.cost, p.unit)}</span>}
                </TableCell>
                <TableCell className="text-right whitespace-nowrap">{p.free ? <Pill>Free</Pill> : p.gainPct !== null ? <GainPill pct={p.gainPct} /> : <Dash />}</TableCell>
                {several && <TableCell className="whitespace-nowrap text-muted-foreground">{p.walletName}</TableCell>}
                <TableCell className="text-right whitespace-nowrap tabular-nums text-muted-foreground">{ago(p.openedAt, now)}</TableCell>
                <TableCell className="whitespace-nowrap">
                  <TradeLinks mint={p.mint} pool={brief?.pool} />
                </TableCell>
                <TableCell className={lastCell}>
                  <ActionsMenu p={p} brief={brief} actions={actions} />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </DragBox>
  );
}

/** Every buy, sell and free receive: the coin, what it was, the price and market cap it happened at, the amount, and for a sell what it made. */
function HistoryTable({ rows, slant, briefs, nativeUsd, now, fmt, several }: TableProps<HistoryRow & { unit: Unit; wallet: string; walletName: string }> & { several: boolean }) {
  return (
    <DragBox min="min-w-[820px]" slant={slant}>
        <TableHeader className="bg-card">
          <TableRow className="hover:bg-transparent">
            <TableHead className={firstHead}>Token</TableHead>
            <TableHead className={head}>Type</TableHead>
            <TableHead className={cn(head, "text-right")}>Price</TableHead>
            <TableHead className={cn(head, "text-right")}>Amount</TableHead>
            <TableHead className={cn(head, "text-right")}>Result</TableHead>
            <TableHead className={cn(head, "text-right")}>When</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((h) => {
            const { label, Icon } = KIND[h.kind];
            const brief = briefs[h.mint];
            const price = h.kind === "received" ? null : entryPriceUsd(h.amount, h.tokens, nativeUsd(h.unit));
            return (
              <TableRow key={`${h.signature}-${h.mint}-${h.kind}`} className="align-top odd:bg-muted/40 hover:bg-muted/60">
                <TableCell className={firstCell}>
                  <TokenCell mint={h.mint} brief={brief} />
                </TableCell>
                <TableCell className="whitespace-nowrap">
                  <span className="inline-flex items-center gap-1.5 font-bold">
                    <Icon className={cn("size-4", h.kind === "sell" ? "text-destructive" : "text-primary")} aria-hidden /> {label}
                  </span>
                  {h.source && <span className="block text-xs text-muted-foreground">{h.source}</span>}
                </TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  <PriceCell price={price} mcap={marketCapAt(price, brief)} />
                </TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  <span className="block font-bold tabular-nums">{h.kind === "received" ? "Free" : fmt(h.amount, h.unit)}</span>
                  <span className="block text-xs text-muted-foreground tabular-nums">
                    {compact(h.tokens)} {brief?.symbol ?? ""}
                  </span>
                </TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  {h.kind === "sell" && h.result !== undefined ? <span className={cn("font-bold tabular-nums", h.result >= 0 ? "text-primary" : "text-destructive")}>{h.result >= 0 ? "+" : "\u2212"}{fmt(Math.abs(h.result), h.unit)}</span> : <Dash />}
                </TableCell>
                <TableCell className="text-right whitespace-nowrap tabular-nums text-muted-foreground">
                  {ago(h.time, now)}
                  {several && <span className="block text-xs">{h.walletName}</span>}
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
                <TokenCell mint={p.mint} brief={brief} />
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                {p.value === null ? <span className="text-sm text-muted-foreground">Dead</span> : <span className="font-bold tabular-nums">{fmt(p.value, p.unit)}</span>}
                {p.free ? <Pill>Free</Pill> : p.gainPct !== null && <GainPill pct={p.gainPct} />}
              </div>
              <ActionsMenu p={p} brief={brief} actions={actions} />
            </div>
            <p className="truncate text-xs text-muted-foreground">
              {p.free ? "Received free" : `Entry ${entry === null ? "n/a" : fmtPrice(entry)}${mcap === null ? "" : ` \u00b7 ${fmtCompactUsd(mcap)} mcap`}`} &middot; {compact(p.tokens)} held &middot; opened {ago(p.openedAt, now)}
              {several && <> &middot; {p.walletName}</>}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

function HistoryCards({ rows, slant, briefs, nativeUsd, now, fmt, several }: TableProps<HistoryRow & { unit: Unit; wallet: string; walletName: string }> & { several: boolean }) {
  return (
    <ul className={boxed(slant)}>
      {rows.map((h) => {
        const { label, Icon } = KIND[h.kind];
        const brief = briefs[h.mint];
        const price = h.kind === "received" ? null : entryPriceUsd(h.amount, h.tokens, nativeUsd(h.unit));
        const mcap = marketCapAt(price, brief);
        return (
          <li key={`${h.signature}-${h.mint}-${h.kind}`} className="flex flex-col gap-2 border-b border-border/60 p-3 last:border-b-0">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <TokenCell mint={h.mint} brief={brief} />
              </div>
              <div className="flex shrink-0 flex-col items-end gap-1">
                <span className="inline-flex items-center gap-1.5 text-sm font-bold">
                  <Icon className={cn("size-4", h.kind === "sell" ? "text-destructive" : "text-primary")} aria-hidden /> {label}
                </span>
                <span className="font-bold tabular-nums">{h.kind === "received" ? "Free" : fmt(h.amount, h.unit)}</span>
                {h.kind === "sell" && h.result !== undefined && <span className={cn("text-xs font-bold tabular-nums", h.result >= 0 ? "text-primary" : "text-destructive")}>{h.result >= 0 ? "+" : "\u2212"}{fmt(Math.abs(h.result), h.unit)}</span>}
              </div>
            </div>
            <p className="truncate text-xs text-muted-foreground">
              {price === null ? "Received free" : `${fmtPrice(price)}${mcap === null ? "" : ` \u00b7 ${fmtCompactUsd(mcap)} mcap`}`} &middot; {compact(h.tokens)} {brief?.symbol ?? ""} &middot; {ago(h.time, now)}
              {several && <> &middot; {h.walletName}</>}
            </p>
          </li>
        );
      })}
    </ul>
  );
}

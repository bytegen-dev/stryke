"use client";

import Link from "next/link";
import Image from "next/image";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AddWalletDialog } from "@/components/AddWalletDialog";
import { ImportWalletDialog } from "@/components/ImportWalletDialog";
import { ConnectButton } from "@/components/ConnectButton";
import { EmptyState, Pill, StatTile, Toggle } from "@/components/kit/kit";
import { Modal } from "@/components/kit/Modal";
import { WalletAvatar } from "@/components/kit/WalletAvatar";
import { ChainIcon } from "@/components/kit/ChainIcon";
import { Marquee } from "@/components/kit/Marquee";
import { WatchSkeleton } from "@/components/skeletons";
import { MarkLoader } from "@/components/MarkLoader";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useFigure, useMoney, useNativeUsd, useSettings } from "@/components/SettingsProvider";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { useWallets } from "@/components/useWallets";
import { useMe } from "@/components/useMe";
import { ago } from "@/lib/ago.ts";
import type { Rules } from "@/lib/cotrader/rules.ts";
import { DOC_PAGES, recapUrl } from "@/lib/links.ts";
import { MAX_NAME_LENGTH, walletLabel } from "@/lib/watch/name.ts";
import { ArrowDownRight, ArrowLeftRight, ArrowRight, ArrowDownToLine, Coins, Trash2, Clapperboard, Layers, EyeOff, Search, SlidersHorizontal, Maximize2, Minimize2, MoreHorizontal, Pencil, ChevronDown, Check, Copy, ExternalLink, Plus, RefreshCw, Scissors, ShieldAlert, Target, TrendingDown, Wallet, X, Eye, LockKeyhole } from "lucide-react";
import { NATIVE, nativeAndStable, walletValue } from "@/lib/displayMoney.ts";
import { addressUrl, chainOf, isAddressFor } from "@/lib/chain/chains.ts";
import type { PublicWatch } from "@/lib/watch/public.ts";
import { buildTransferBatchTx } from "@/lib/wallet/transfer.ts";
import { readSolanaWalletBalances, type SolanaWalletBalances, type SplTokenBalance } from "@/lib/wallet/solana-balances.ts";
import type { TokenBrief } from "@/lib/tokens/batch.ts";
import { PnlToggle, usePnlRange } from "@/components/PnlToggle";
import { WalletOptions } from "@/components/WalletOptions";
import { activeCount, applyView, DEFAULT_VIEW, parseView, type View } from "@/lib/watch/view.ts";
import { cn } from "@/lib/utils";

/** How often the page re-reads what the server has stored, and how often while a wallet is still being read for the first time. */
/** Stands in for a figure that has not been read yet. */
const DASHES = "\u2013\u2013\u2013";
/** A sync that has not answered by now is given up on, so the page never says "Syncing" for ever; the server carries on and the next read shows the result. */
const CHECK_GIVE_UP_MS = 45_000;
const READ_EVERY_MS = 60_000;
const READING_POLL_MS = 5_000;

interface Data {
  watches: PublicWatch[];
  alerts: unknown[];
  max: number;
}

const VIEW_KEY = "replay:watch-view";

const offset = () => -new Date().getTimezoneOffset();

/**
 * The CoTrader's watch page: the wallets being watched and your own rules for each (their positions and trades are on the Trades page). The page checks the
 * wallet when it opens and every minute while it stays open (a check reads only what is new); the scheduler and Helius webhooks check it when the page is closed, and
 * alerts reach the person as push notifications.
 */
export function WatchPanel() {
  const me = useMe();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [adding, setAdding] = useState(false);
  /** Any number of wallets can be open (even a single one can be folded): undefined is "just the first". */
  const [view, setViewState] = useState<View>(DEFAULT_VIEW);
  const [options, setOptions] = useState(false);
  // The person's search, sort, filters and hidden wallets are kept in this browser, so the list is the way they left it.
  useEffect(() => {
    try {
      const saved = localStorage.getItem(VIEW_KEY);
      if (saved) setTimeout(() => setViewState(parseView(JSON.parse(saved))), 0);
    } catch {
      /* private window: the list simply starts plain */
    }
  }, []);
  const setView = useCallback((next: View) => {
    setViewState(next);
    try {
      localStorage.setItem(VIEW_KEY, JSON.stringify({ sort: next.sort, filters: next.filters, hidden: next.hidden, showHidden: next.showHidden }));
    } catch {
      /* not saved; it still applies for now */
    }
  }, []);
  const [openIds, setOpenIds] = useState<string[] | undefined>(undefined);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/watch", { cache: "no-store" });
      if (!res.ok) {
        setError("Couldn't load your wallets. Check your connection and try again.");
        return;
      }
      const next = (await res.json()) as Data;
      setData(next);
      setNow(Math.floor(Date.now() / 1000));
    } catch {
      setError("Couldn't load your wallets. Check your connection and try again."); // the next check tries again
    }
  }, []);

  const check = useCallback(async () => {
    setChecking(true);
    try {
      const res = await fetch("/api/watch/check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ utcOffsetMinutes: offset() }), signal: AbortSignal.timeout(CHECK_GIVE_UP_MS) });
      const j = (await res.json().catch(() => null)) as { error?: unknown; results?: { error?: unknown }[] } | null;
      if (!res.ok) setError(typeof j?.error === "string" ? j.error : "Couldn't sync your wallet.");
      else setError(j?.results?.find((r) => typeof r.error === "string")?.error as string | undefined ?? null);
      await load();
    } catch (e) {
      if (e instanceof DOMException && e.name === "TimeoutError") {
        // Slow, not broken: the server is still working, so just read what it has stored so far.
        setError(null);
        await load();
      } else {
        setError("Couldn't reach the server. Check your connection.");
      }
    } finally {
      setChecking(false);
    }
  }, [load]);

  // When signed in: load what there is and sync once, which also tells the server the person's time zone (for "today"). After that the page only reads what the server
  // has stored, every minute while it is in view, or every few seconds while a wallet is being read for the first time. Syncing is the server's job (the scheduler, and
  // Helius when a wallet trades); the Sync button forces a check.
  const signedIn = me !== undefined && me !== null;
  const reading = (data?.watches ?? []).some((w) => w.checkedAt === null && !w.lastError);
  useEffect(() => {
    if (!signedIn) return;
    let alive = true;
    void (async () => {
      await load();
      if (alive) await check();
    })();
    return () => {
      alive = false;
    };
  }, [signedIn, load, check]);
  useEffect(() => {
    if (!signedIn) return;
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, reading ? READING_POLL_MS : READ_EVERY_MS);
    return () => clearInterval(timer);
  }, [signedIn, reading, load]);

  // "/wallets?add=1" (the Overview's button) opens the dialog straight away, and then drops the mark from the address so a reload does not open it again.
  useEffect(() => {
    if (!signedIn || typeof window === "undefined" || !new URLSearchParams(window.location.search).has("add")) return;
    window.history.replaceState(null, "", window.location.pathname);
    const id = setTimeout(() => setAdding(true), 0);
    return () => clearTimeout(id);
  }, [signedIn]);

  /** A wallet was added (the dialog did it): show it and read it straight away. */
  async function added() {
    await load();
    void check();
  }

  async function stop(id: string) {
    await fetch("/api/watch/remove", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id }) });
    await load();
  }

  const shown = useMemo(() => applyView(data?.watches ?? [], view), [data, view]);
  const hiddenOut = view.showHidden ? 0 : (data?.watches ?? []).filter((w) => view.hidden.includes(w.id)).length;

  if (me === undefined) return <WatchSkeleton />;
  if (me === null) {
    return (
      <section className="flex max-w-xl flex-col gap-4 border border-border bg-secondary p-5 sm:p-6" aria-label="Sign in">
        <h2 className="text-lg font-bold">Connect your wallet to start</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">The CoTrader watches a wallet for you. Connect yours first, so your wallets and rules are kept for you.</p>
        <ConnectButton align="start" />
      </section>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      {error && (
        <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3.5 py-3 text-sm font-bold">
          {error}
        </p>
      )}

      {data === null && !error && <WatchSkeleton />}

      {data !== null && data.watches.length === 0 ? (
        <div className="cut-card">
          <EmptyState
            icon={Wallet}
            title="Which wallet do you trade with, or wish to track?"
            action={
              <button type="button" onClick={() => setAdding(true)} className="cut-btn cut-btn-solid mt-1 inline-flex h-11 items-center gap-2 px-6 text-sm font-bold">
                <Plus className="size-4" aria-hidden /> Add a wallet
              </button>
            }
          >
            The CoTrader follows it and tells you when your rules are met.{" "}
            <a href={DOC_PAGES.watching} target="_blank" rel="noopener noreferrer" className="font-bold text-foreground underline underline-offset-4 hover:text-primary">
              Read the docs
            </a>
          </EmptyState>
        </div>
      ) : (
        data !== null && (
          <div className="flex w-full flex-wrap items-center justify-between gap-3 sm:flex-nowrap">
            <div className="flex h-11 min-w-0 basis-full items-center border border-border bg-background/40 transition-colors focus-within:border-primary/60 sm:max-w-80 sm:flex-1 sm:basis-auto">
              <Search className="ml-3 size-4 shrink-0 text-muted-foreground" aria-hidden />
              <Input value={view.query} onChange={(e) => setViewState({ ...view, query: e.target.value })} placeholder="Search wallets" aria-label="Search your wallets" className="h-full min-w-0 flex-1 rounded-none border-0 bg-transparent px-2 text-sm shadow-none focus-visible:ring-0" />
              {view.query && (
                <button type="button" onClick={() => setViewState({ ...view, query: "" })} aria-label="Clear the search" className="mr-1 grid size-6 shrink-0 place-items-center text-muted-foreground hover:text-foreground">
                  <X className="size-4" aria-hidden />
                </button>
              )}
              <button type="button" onClick={() => setOptions(true)} aria-label="Sort and filter" title="Sort and filter" className="relative grid h-full w-11 shrink-0 place-items-center border-l border-border text-muted-foreground transition-colors hover:text-foreground">
                <SlidersHorizontal className="size-4" aria-hidden />
                {activeCount(view) > 0 && <span className="absolute right-1 top-1 grid min-w-4 place-items-center bg-primary px-1 text-[10px] font-bold tabular-nums text-primary-foreground">{activeCount(view)}</span>}
              </button>
            </div>
            <TooltipProvider delayDuration={100}>
              <Tooltip>
                {/* A disabled button gets no pointer events, so the tooltip hangs on the span around it. */}
                <TooltipTrigger asChild>
                  <span tabIndex={data.watches.length >= data.max ? 0 : -1} className="inline-flex w-full shrink-0 sm:w-auto">
                    <button type="button" onClick={() => setAdding(true)} disabled={data.watches.length >= data.max} className="cut-btn cut-btn-solid inline-flex h-11 w-full shrink-0 items-center justify-center gap-2 px-5 text-sm font-bold disabled:pointer-events-none disabled:opacity-50 sm:w-auto">
                      <Plus className="size-4" aria-hidden /> Add a wallet
                    </button>
                  </span>
                </TooltipTrigger>
                {data.watches.length >= data.max && <TooltipContent side="bottom">You can watch up to {data.max} wallets</TooltipContent>}
              </Tooltip>
            </TooltipProvider>
          </div>
        )
      )}

      {data !== null && data.watches.length > 0 && shown.length === 0 && (
        <div className="border border-border">
          <EmptyState icon={Search} title="No wallet matches">
            {view.query ? "Try another name or address, or " : "Change the filters, or "}
            <button type="button" onClick={() => setView({ ...DEFAULT_VIEW, hidden: view.hidden })} className="font-bold text-foreground underline underline-offset-4 hover:text-primary">
              reset the list
            </button>
            .
          </EmptyState>
        </div>
      )}

      {shown.map((w, i) => (
        <WatchCard
          key={w.id}
          watch={w}
          watches={data?.watches ?? []}
          now={now}
          checking={checking}
          hidden={view.hidden.includes(w.id)}
          onHide={() => setView({ ...view, hidden: view.hidden.includes(w.id) ? view.hidden.filter((x) => x !== w.id) : [...view.hidden, w.id] })}
          open={openIds === undefined ? i === 0 : openIds.includes(w.id)}
          onToggle={() => {
            const now = openIds ?? shown.slice(0, 1).map((x) => x.id);
            setOpenIds(now.includes(w.id) ? now.filter((x) => x !== w.id) : [...now, w.id]);
          }}
          onCheck={() => void check()}
          onStop={() => void stop(w.id)}
          onSaved={() => void load()}
        />
      ))}

      {hiddenOut > 0 && (
        <p className="text-sm text-muted-foreground">
          {hiddenOut} hidden wallet{hiddenOut === 1 ? "" : "s"}. Still watched, and still alerting you.{" "}
          <button type="button" onClick={() => setView({ ...view, showHidden: true })} className="font-bold text-foreground underline underline-offset-4 hover:text-primary">
            Show
          </button>
        </p>
      )}

      <WalletOptions open={options} onClose={() => setOptions(false)} view={view} onChange={setView} watches={data?.watches ?? []} />

      <AddWalletDialog open={adding} onClose={() => setAdding(false)} ownWallet={me.account.login === null ? me.account.wallet : null} watched={(data?.watches ?? []).map((w) => w.wallet)} onAdded={() => void added()} />
    </div>
  );
}

const RULES_TOTAL = 5;
const rulesOn = (r: Rules) => [r.stopAlertPct, r.giveBackPct, r.dailyTarget, r.dailyMaxLoss].filter((v) => v !== undefined).length + (r.trims && r.trims.length > 0 ? 1 : 0);

/** One watched wallet: who it is and whether it is being read, the numbers that matter, then its positions and its rules on two tabs. */
export function WatchCard({ watch, watches, now, checking, hidden = false, onHide, open, onToggle, onCheck, onStop, onSaved }: { watch: PublicWatch; watches: PublicWatch[]; now: number; checking: boolean; /** This wallet is one the person hid (shown only while hidden wallets are shown). */ hidden?: boolean; onHide?: () => void; /** Whether this one is open. Undefined means it cannot be folded (no fold button). */ open?: boolean; onToggle?: () => void; onCheck: () => void; onStop: () => void; onSaved: () => void }) {
  const [confirming, setConfirming] = useState(false);
  const [copied, setCopied] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [sending, setSending] = useState(false);
  const [importing, setImporting] = useState(false);
  const [draft, setDraft] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  async function saveName() {
    setRenaming(false);
    await fetch("/api/watch/rename", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: watch.id, name: draft }) });
    onSaved();
  }
  const stacked = open !== undefined;
  const shut = stacked && !open;
  const first = watch.checkedAt === null;
  const on = rulesOn(watch.rules);
  const fmt = useMoney();
  const figure = useFigure();
  const nativeUsd = useNativeUsd();
  /** The wallet's own coin and its stablecoins together, in its own coin. */
  const balance = walletValue(watch.nativeBalance, watch.stableBalance, nativeUsd(watch.unit));
  /** The whole portfolio: what the wallet holds in its own coin and stablecoins, plus its tokens. */
  const portfolio = balance === null ? null : balance + watch.view.reduce((sum, v) => sum + (v.value ?? 0), 0);
  const portfolioFigure = figure(portfolio ?? 0, watch.unit);
  const { settings } = useSettings();
  // With stablecoins in the wallet, the small line under the figure says how much of it is stablecoins.
  const portfolioSub = (settings.second === NATIVE && !settings.hideBalances && portfolio !== null ? nativeAndStable(portfolio, watch.stableBalance, nativeUsd(watch.unit), watch.unit) : null) ?? portfolioFigure.sub;
  const [pnlRange] = usePnlRange();
  const pnlValue = watch.pnl[pnlRange];
  const pnlFigure = figure(pnlValue, watch.unit);
  const coinsValue = watch.view.reduce((sum, p) => sum + (p.value ?? 0), 0);
  /** The chain this wallet is on, and where to look it up (null when that chain has no explorer yet). */
  const chain = chainOf(watch.chain);
  const explorer = addressUrl(chain, watch.wallet);

  function copy() {
    void navigator.clipboard?.writeText(watch.wallet).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  }

  return (
    <section aria-label={`Wallet ${walletLabel(watch)}`} className={cn("cut-card flex flex-col p-5 transition-opacity sm:p-6", hidden && "opacity-60")}>
      <div className={cn("flex justify-between gap-x-4 gap-y-4", shut ? "flex-nowrap items-center" : "flex-wrap items-start sm:flex-nowrap")}>
        <div className="flex min-w-0 flex-1 items-center gap-4 sm:flex-none">
          <WalletAvatar address={watch.wallet} size={52} />
          <div className="flex min-w-0 flex-col gap-1.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
              {renaming ? (
                <form
                  className="flex items-center gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void saveName();
                  }}
                >
                  <Input autoFocus aria-label="Wallet name" value={draft} maxLength={MAX_NAME_LENGTH} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setRenaming(false)} placeholder="Name this wallet" className="h-9 w-48 rounded-none" />
                  <button type="submit" className="text-sm font-bold underline underline-offset-4 hover:text-primary">
                    Save
                  </button>
                  <button type="button" onClick={() => setRenaming(false)} className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">
                    Cancel
                  </button>
                </form>
              ) : (
                <>
                  <TooltipProvider delayDuration={100}>
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button
                          type="button"
                          onClick={copy}
                          className="max-w-full shrink-0 truncate whitespace-nowrap text-left font-heading text-xl font-bold tracking-tight underline-offset-4 hover:underline focus-visible:underline"
                          title={watch.name ? undefined : watch.wallet}
                        >
                          {walletLabel(watch)}
                        </button>
                      </TooltipTrigger>
                      {watch.name && <TooltipContent side="top">{watch.wallet} (click to copy)</TooltipContent>}
                    </Tooltip>
                  </TooltipProvider>
                  <button type="button" onClick={() => { setDraft(watch.name); setRenaming(true); }} aria-label={watch.name ? "Rename this wallet" : "Name this wallet"} title={watch.name ? "Rename" : "Name this wallet"} className={cn("size-7 place-items-center text-muted-foreground transition-colors hover:text-primary", shut ? "hidden sm:grid" : "grid")}>
                    <Pencil className="size-4" aria-hidden />
                  </button>
                </>
              )}
              {/* Which chain this wallet is on, since watches on different chains sit side by side. */}
              <TooltipProvider delayDuration={100}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <span role="img" aria-label={`${chain.label} chain`} className="grid size-7 shrink-0 place-items-center">
                      <ChainIcon chain={watch.chain} className="size-4" />
                    </span>
                  </TooltipTrigger>
                  <TooltipContent side="top">{chain.label}</TooltipContent>
                </Tooltip>
              </TooltipProvider>
              <span className={cn("inline-flex h-6 items-center gap-1 border px-2 text-[10px] font-bold uppercase tracking-wide", watch.imported ? "border-primary/30 bg-primary/5 text-primary" : "border-border bg-secondary text-muted-foreground")}>
                {watch.imported ? <LockKeyhole className="size-3" aria-hidden /> : <Eye className="size-3" aria-hidden />}
                {watch.imported ? "Imported" : "Watching"}
              </span>
              <button type="button" onClick={copy} aria-label="Copy the address" className={cn("size-7 place-items-center text-muted-foreground transition-colors hover:text-primary", shut ? "hidden sm:grid" : "grid")}>
                {copied ? <Check className="size-4 text-primary" aria-hidden /> : <Copy className="size-4" aria-hidden />}
              </button>
              {explorer && (
                <a href={explorer} target="_blank" rel="noreferrer" aria-label={`Open on ${chain.label} explorer`} title={`Open on ${chain.label} explorer`} className={cn("size-7 place-items-center text-muted-foreground transition-colors hover:text-primary", shut ? "hidden sm:grid" : "grid")}>
                  <ExternalLink className="size-4" aria-hidden />
                </a>
              )}
            </div>
            {shut && (
              <p className="text-xs text-muted-foreground sm:hidden">
                {portfolio === null ? "Not read" : fmt(portfolio, watch.unit)}
              </p>
            )}
            <div className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
              {watch.lastError ? (
                <span className="size-2 shrink-0 bg-destructive" aria-hidden />
              ) : first ? (
                <MarkLoader className="size-3.5 shrink-0 text-primary" />
              ) : (
                <span className="size-2 shrink-0 bg-primary" aria-hidden />
              )}
              <Marquee onHover className="min-w-0 flex-1">
                <span className={watch.lastError ? "font-medium text-destructive" : undefined}>
                  {watch.lastError ?? (first ? "Reading this wallet for the first time. This can take up to a minute." : `Synced ${ago(watch.checkedAt!, now)}`)}
                </span>
              </Marquee>
            </div>
          </div>
        </div>
        {/* Keep Sync visible beside the menu; less frequent actions stay grouped in the menu. */}
        <div className="flex shrink-0 items-center gap-2 sm:gap-4">
          {shut && (
            <span className="hidden text-sm text-muted-foreground sm:block">
              {portfolio === null ? "Not read" : fmt(portfolio, watch.unit)}
            </span>
          )}
          <button type="button" onClick={onCheck} disabled={checking} aria-label="Sync wallet now" title={checking ? "Syncing" : "Sync"} className="grid size-9 shrink-0 place-items-center border border-border text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground disabled:opacity-60 focus-visible:outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50">
            {checking ? <MarkLoader className="size-4" /> : <RefreshCw className="size-4" aria-hidden />}
          </button>
          <Popover open={menuOpen} onOpenChange={setMenuOpen}>
            <PopoverTrigger asChild>
              <button type="button" aria-label="Wallet actions" title="More" className="grid size-9 shrink-0 place-items-center border border-border text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground focus-visible:outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50">
                <MoreHorizontal className="size-4" aria-hidden />
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-56 p-1">
              <Link href={`/trades?wallet=${watch.id}`} onClick={() => setMenuOpen(false)} className="flex w-full items-center gap-2.5 rounded-sm px-2.5 py-2 text-left text-sm font-bold text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:bg-secondary">
                <ArrowLeftRight className="size-4 shrink-0" aria-hidden /> Trades
              </Link>
              {watch.chain === "solana" && (watch.imported ? (
                <button type="button" onClick={() => { setMenuOpen(false); setSending(true); }} className="flex w-full items-center gap-2.5 rounded-sm px-2.5 py-2 text-left text-sm font-bold text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:bg-secondary">
                  <ArrowRight className="size-4 shrink-0" aria-hidden /> Transfer funds
                </button>
              ) : (
                <button type="button" onClick={() => { setMenuOpen(false); setImporting(true); }} className="flex w-full items-center gap-2.5 rounded-sm px-2.5 py-2 text-left text-sm font-bold text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:bg-secondary">
                  <LockKeyhole className="size-4 shrink-0" aria-hidden /> Import wallet
                </button>
              ))}
              <a href={recapUrl(watch.wallet)} target="_blank" rel="noopener noreferrer" onClick={() => setMenuOpen(false)} className="flex w-full items-center gap-2.5 rounded-sm px-2.5 py-2 text-left text-sm font-bold text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:bg-secondary">
                <Clapperboard className="size-4 shrink-0" aria-hidden /> Recap
                <span className="sr-only">(opens Replay in a new tab)</span>
              </a>
              {onHide && (
                <button type="button" onClick={() => { setMenuOpen(false); onHide(); }} className="flex w-full items-center gap-2.5 rounded-sm px-2.5 py-2 text-left text-sm font-bold text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:bg-secondary">
                  {hidden ? <Eye className="size-4 shrink-0" aria-hidden /> : <EyeOff className="size-4 shrink-0" aria-hidden />} {hidden ? "Unhide" : "Hide"}
                </button>
              )}
              <div className="my-1 h-px bg-border" role="separator" />
              <button type="button" onClick={() => { setMenuOpen(false); setConfirming(true); }} className="flex w-full items-center gap-2.5 rounded-sm px-2.5 py-2 text-left text-sm font-bold text-destructive transition-colors hover:bg-destructive/10 focus-visible:outline-none focus-visible:bg-destructive/10">
                <Trash2 className="size-4 shrink-0" aria-hidden /> Delete wallet
              </button>
            </PopoverContent>
          </Popover>
          {stacked && (
            <button type="button" onClick={onToggle} aria-expanded={open} aria-label={open ? "Collapse this wallet" : "Expand this wallet"} title={open ? "Collapse" : "Expand"} className="grid size-9 shrink-0 place-items-center border border-border text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground">
              {open ? <Minimize2 className="size-4" aria-hidden /> : <Maximize2 className="size-4" aria-hidden />}
            </button>
          )}
        </div>
      </div>

      {/* A stacked wallet opens and closes by animating its height, so it moves instead of jumping. */}
      <div className={cn("grid transition-[grid-template-rows,opacity] duration-300 ease-out", shut ? "grid-rows-[0fr] opacity-0" : "grid-rows-[1fr] opacity-100")} inert={shut}>
        <div className="-m-1 overflow-hidden p-1">
          <div className="flex flex-col gap-6 pt-6">
      <div className="grid auto-rows-fr grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={Wallet} label="Portfolio" loading={first || checking} value={portfolio === null ? (first ? DASHES : "Not read") : portfolioFigure.main} hint={[portfolioSub, balance !== null && coinsValue > 0 ? `${fmt(coinsValue, watch.unit)} in tokens` : null].filter(Boolean).join(" · ") || undefined} />
        <StatTile icon={Target} label="P&L" action={<PnlToggle />} loading={first || checking} hint={first ? undefined : (pnlFigure.sub ?? undefined)} value={first ? DASHES : pnlFigure.main} tone={first || pnlValue === 0 ? undefined : pnlValue > 0 ? "good" : "bad"} />
        <StatTile icon={Layers} label="Open positions" value={watch.view.length} href={`/trades?wallet=${watch.id}`} />
        <StatTile icon={ShieldAlert} label="Rules on" value={`${on} of ${RULES_TOTAL}`} />
      </div>

      {/* Rules fold out: a custom fold, not a native one, so it opens by animating its height like the rest. */}
      <div className="flex flex-col border border-border">
        <button type="button" onClick={() => setRulesOpen((o) => !o)} aria-expanded={rulesOpen} aria-controls={`rules-${watch.id}`} className="no-press flex h-12 w-full items-center gap-3 px-4 text-left transition-colors hover:bg-secondary">
          <ShieldAlert className="size-4 shrink-0 text-primary" aria-hidden />
          <span className="text-sm font-bold">Rules</span>
          <Pill tone={on > 0 ? "good" : "muted"}>{on} of {RULES_TOTAL} on</Pill>
          <ChevronDown className={cn("ml-auto size-4 text-muted-foreground transition-transform duration-300", rulesOpen && "rotate-180")} aria-hidden />
        </button>
        <div id={`rules-${watch.id}`} className={cn("grid transition-[grid-template-rows,opacity] duration-300 ease-out", rulesOpen ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0")} inert={!rulesOpen}>
          <div className="-m-1 overflow-hidden p-1">
            <div className="border-t border-border p-4 sm:p-5">
              <RulesForm watch={watch} onSaved={onSaved} />
            </div>
          </div>
        </div>
      </div>
          </div>
        </div>
      </div>

      <Modal open={confirming} onClose={() => setConfirming(false)} title="Delete this wallet?">
        <p className="text-sm leading-relaxed text-muted-foreground">
          <span className="font-bold text-foreground" title={watch.wallet}>{walletLabel(watch)}</span> will be removed from your watchlist along with its saved positions, rules and alerts. This cannot be undone, but you can add the address again later. Nothing on the wallet itself changes.
        </p>
        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          <button type="button" onClick={() => setConfirming(false)} className="inline-flex h-11 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary">
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              setConfirming(false);
              onStop();
            }}
            className="cut-btn cut-btn-danger inline-flex h-11 items-center px-6 text-sm font-bold"
          >
            Delete wallet
          </button>
        </div>
      </Modal>
      {sending && <SendDialog watch={watch} watches={watches} onClose={() => setSending(false)} />}
      <ImportWalletDialog watch={watch} open={importing} onClose={() => setImporting(false)} onImported={onSaved} />
    </section>
  );
}

const toText = (n: number | undefined) => (n === undefined ? "" : String(n));
const toNumber = (s: string) => (s.trim() === "" ? undefined : Number(s));
const valid = (v: string) => v.trim() !== "" && Number.isFinite(Number(v)) && Number(v) > 0;

interface TransferRecipientDraft {
  id: number;
  to: string;
  amount: string;
}

interface TransferToken {
  id: string;
  symbol: string;
  name: string;
  mint?: string;
  decimals: number;
  balance: number | null;
  program?: SplTokenBalance["program"];
}

interface TransferSource {
  id: string;
  wallet: string;
  label: string;
}

const MAX_TRANSFER_RECIPIENTS = 5;
const SOL_FEE_BUFFER = 0.00001;

function compactAmount(value: number, decimals: number) {
  const text = value.toFixed(Math.min(decimals, 18));
  return text.includes(".") ? text.replace(/0+$/, "").replace(/\.$/, "") : text;
}

/** One reviewed transaction can split the chosen asset across up to five recipients. */
function SendDialog({ watch, watches, onClose }: { watch: PublicWatch; watches: PublicWatch[]; onClose: () => void }) {
  const chain = chainOf("solana");
  const { signer, connect, disconnect } = useSigningWallet();
  const { wallets } = useWallets();
  const [sourceId, setSourceId] = useState(watch.id);
  const [tokenId, setTokenId] = useState("native");
  const [recipients, setRecipients] = useState<TransferRecipientDraft[]>([{ id: 1, to: "", amount: "" }]);
  const nextRecipientId = useRef(2);
  const [balanceResult, setBalanceResult] = useState<{ key: string; data?: SolanaWalletBalances; error?: string } | null>(null);
  const [briefResult, setBriefResult] = useState<{ key: string; tokens: Record<string, TokenBrief> } | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [step, setStep] = useState<"form" | "review">("form");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const sources = useMemo<TransferSource[]>(() => {
    const list = watches.filter((w) => w.chain === "solana" && w.imported).map((w) => ({ id: w.id, wallet: w.wallet, label: w.name || walletLabel(w) }));
    const matchingWatch = watches.find((w) => w.chain === "solana" && w.wallet === signer?.address);
    if (signer && !list.some((s) => s.wallet === signer.address) && (!matchingWatch || matchingWatch.imported)) {
      list.push({ id: `connected:${signer.address}`, wallet: signer.address, label: "Connected wallet" });
    }
    return list;
  }, [signer, watches]);
  const source = sources.find((s) => s.id === sourceId) ?? sources.find((s) => s.wallet === watch.wallet) ?? sources[0];
  const sourceWallet = source?.wallet;
  const loadKey = `${sourceWallet ?? ""}:${refreshKey}`;
  const activeBalances = balanceResult?.key === loadKey ? balanceResult.data : null;
  const balanceError = balanceResult?.key === loadKey ? balanceResult.error : null;
  const tokenBriefs = useMemo(() => briefResult?.key === loadKey ? briefResult.tokens : {}, [briefResult, loadKey]);
  const reading = Boolean(sourceWallet && balanceResult?.key !== loadKey);

  useEffect(() => {
    if (!sourceWallet) return;
    let active = true;
    const key = `${sourceWallet}:${refreshKey}`;
    void readSolanaWalletBalances(sourceWallet).then(async (data) => {
      if (!active) return;
      setBalanceResult({ key, data });
      const mints = data.tokens.slice(0, 30).map((t) => t.mint);
      if (mints.length) {
        const response = await fetch(`/api/tokens/batch?mints=${encodeURIComponent(mints.join(","))}`, { cache: "no-store" }).catch(() => null);
        if (response?.ok) {
          const body = (await response.json().catch(() => ({}))) as { tokens?: Record<string, TokenBrief> };
          if (active) setBriefResult({ key, tokens: body.tokens ?? {} });
        }
      }
    }).catch((e) => {
      if (active) setBalanceResult({ key, error: e instanceof Error ? e.message : "Could not read this wallet's balances." });
    });
    return () => { active = false; };
  }, [refreshKey, sourceWallet]);

  const tokens = useMemo<TransferToken[]>(() => {
    const stableByMint = new Map(chain.stables.map((stable) => [stable.address, stable]));
    const native: TransferToken = { id: "native", symbol: chain.native.symbol, name: chain.native.name, decimals: 9, balance: activeBalances?.native ?? null };
    const held = activeBalances?.tokens.map((heldToken) => {
      const stable = stableByMint.get(heldToken.mint);
      const brief = tokenBriefs[heldToken.mint];
      const fallback = `${heldToken.mint.slice(0, 4)}…${heldToken.mint.slice(-4)}`;
      return {
        id: heldToken.mint,
        mint: heldToken.mint,
        symbol: stable?.symbol ?? brief?.symbol ?? fallback,
        name: stable?.symbol ?? brief?.name ?? fallback,
        decimals: heldToken.decimals,
        balance: heldToken.amount,
        program: heldToken.program,
      };
    }) ?? [];
    return [native, ...held];
  }, [activeBalances, chain, tokenBriefs]);
  const token = tokens.find((t) => t.id === tokenId) ?? tokens[0];
  const total = recipients.reduce((sum, recipient) => sum + (valid(recipient.amount) ? Number(recipient.amount) : 0), 0);
  const hasNativeFee = (activeBalances?.native ?? 0) >= SOL_FEE_BUFFER;
  const exceedsBalance = token.balance !== null && total > Math.max(0, token.balance - (token.mint ? 0 : SOL_FEE_BUFFER));
  const recipientsValid = recipients.every((recipient) => isAddressFor("solana", recipient.to.trim()) && valid(recipient.amount));
  const enteredRecipients = recipients.filter((r) => r.to.trim());
  const duplicateRecipients = new Set(enteredRecipients.map((r) => r.to.trim())).size !== enteredRecipients.length;
  const signerMatches = Boolean(source && signer?.address === source.wallet);
  const canReview = Boolean(source && !reading && activeBalances && token.balance !== null && recipientsValid && !duplicateRecipients && !exceedsBalance && hasNativeFee);
  const savedRecipientWallets = watches.filter((w) => w.chain === "solana" && w.wallet !== source?.wallet);

  function updateRecipient(id: number, update: Partial<TransferRecipientDraft>) {
    setRecipients((rows) => rows.map((row) => row.id === id ? { ...row, ...update } : row));
  }

  function maxFor(recipientId: number) {
    if (token.balance === null) return 0;
    const otherAmounts = recipients.reduce((sum, row) => sum + (row.id !== recipientId && valid(row.amount) ? Number(row.amount) : 0), 0);
    const reserve = token.mint ? 0 : SOL_FEE_BUFFER;
    return Math.max(0, token.balance - otherAmounts - reserve);
  }

  async function send() {
    if (!source || !token || !signerMatches || !canReview || !signer) return;
    setError(null);
    setBusy(true);
    try {
      const tx = await buildTransferBatchTx({
        from: source.wallet,
        recipients: recipients.map((recipient) => ({ to: recipient.to.trim(), amount: Number(recipient.amount) })),
        mint: token.mint,
        decimals: token.decimals,
        tokenProgram: token.program,
      });
      const signature = await signer.signAndSendTransaction(tx);
      setDone(signature);
    } catch (e) {
      setError(e instanceof Error ? e.message : "The transfer could not be completed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open onClose={onClose} title="Transfer funds" className="sm:max-w-xl">
      {done ? (
        <div className="flex flex-col gap-4">
          <div className="flex items-start gap-3 border border-primary/30 bg-primary/5 p-4">
            <Check className="mt-0.5 size-5 shrink-0 text-primary" aria-hidden />
            <div>
              <p className="font-bold">Transfer confirmed</p>
              <p className="mt-1 text-sm text-muted-foreground">{compactAmount(total, token.decimals)} {token.symbol} sent to {recipients.length} wallet{recipients.length === 1 ? "" : "s"}.</p>
            </div>
          </div>
          <a href={`https://solscan.io/tx/${done}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-2 text-sm font-bold underline underline-offset-4 hover:text-primary">
            View transaction <ExternalLink className="size-3.5" aria-hidden />
          </a>
          <div className="flex justify-end">
            <button type="button" onClick={onClose} className="cut-btn cut-btn-solid inline-flex h-11 items-center px-6 text-sm font-bold">Done</button>
          </div>
        </div>
      ) : step === "form" ? (
        <div className="flex flex-col gap-5">
          <p className="text-sm leading-relaxed text-muted-foreground">Choose a source, select any token it holds, then split the transfer across saved wallets or pasted addresses. Your wallet reviews one transaction before anything moves.</p>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-bold text-muted-foreground">From wallet</span>
              <TransferPicker value={source?.id ?? ""} onChange={setSourceId} placeholder="Choose a wallet" options={sources.map((item) => ({ id: item.id, title: item.label, detail: `${item.wallet.slice(0, 6)}…${item.wallet.slice(-4)}` }))} />
            </div>
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-muted-foreground">Token</span>
                <button type="button" onClick={() => setRefreshKey((n) => n + 1)} disabled={reading} aria-label="Refresh wallet balances" title="Refresh balances" className="text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50">
                  <RefreshCw className={cn("size-3.5", reading && "animate-spin")} aria-hidden />
                </button>
              </div>
              <TransferPicker
                value={token.id}
                onChange={setTokenId}
                placeholder={reading ? "Loading tokens…" : "Choose a token"}
                searchable
                options={tokens.map((item) => ({
                  id: item.id,
                  title: item.symbol,
                  detail: item.balance === null ? item.name : `${item.name} · ${compactAmount(item.balance, item.decimals)} ${item.symbol}`,
                  icon: item.mint ? Coins : Wallet,
                }))}
              />
              {balanceError && <p className="text-xs text-destructive">{balanceError} <button type="button" onClick={() => setRefreshKey((n) => n + 1)} className="font-bold underline">Retry</button></p>}
            </div>
          </div>

          <section className="flex flex-col gap-3" aria-labelledby="transfer-recipients-title">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h3 id="transfer-recipients-title" className="text-sm font-bold">Recipients</h3>
                <p className="text-xs text-muted-foreground">Set a separate amount for each wallet.</p>
              </div>
              <span className="text-xs tabular-nums text-muted-foreground">{recipients.length}/{MAX_TRANSFER_RECIPIENTS}</span>
            </div>
            {recipients.map((recipient, index) => (
              <div key={recipient.id} className="flex flex-col gap-3 border border-border bg-background/40 p-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-muted-foreground">Wallet {index + 1}</span>
                  {recipients.length > 1 && (
                    <button type="button" onClick={() => setRecipients((rows) => rows.filter((row) => row.id !== recipient.id))} aria-label={`Remove wallet ${index + 1}`} className="text-muted-foreground hover:text-destructive">
                      <X className="size-4" aria-hidden />
                    </button>
                  )}
                </div>
                <div className="flex gap-2">
                  <Input value={recipient.to} onChange={(e) => updateRecipient(recipient.id, { to: e.target.value })} placeholder="Paste a Solana address" aria-label={`Recipient ${index + 1} address`} className="h-10 min-w-0 flex-1 rounded-none font-mono text-xs" />
                  <SavedWalletPicker wallets={savedRecipientWallets} onPick={(wallet) => updateRecipient(recipient.id, { to: wallet.wallet })} />
                </div>
                {recipient.to.trim() && !isAddressFor("solana", recipient.to.trim()) && <p className="-mt-2 text-xs text-destructive">Enter a valid Solana address.</p>}
                <div className="flex items-end gap-2">
                  <label className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <span className="text-xs font-bold text-muted-foreground">Amount ({token.symbol})</span>
                    <Input inputMode="decimal" value={recipient.amount} onChange={(e) => updateRecipient(recipient.id, { amount: e.target.value })} placeholder="0.00" aria-label={`Amount for wallet ${index + 1}`} className="h-10 rounded-none tabular-nums" />
                  </label>
                  <button type="button" disabled={reading || token.balance === null || maxFor(recipient.id) <= 0} onClick={() => updateRecipient(recipient.id, { amount: compactAmount(maxFor(recipient.id), token.decimals) })} className="h-10 border border-primary/50 px-3 text-xs font-bold text-primary transition-colors hover:bg-primary/10 disabled:opacity-40">Max</button>
                </div>
              </div>
            ))}
            {recipients.length < MAX_TRANSFER_RECIPIENTS && (
              <button type="button" onClick={() => setRecipients((rows) => [...rows, { id: nextRecipientId.current++, to: "", amount: "" }])} className="inline-flex h-10 items-center justify-center gap-2 border border-dashed border-primary/50 text-sm font-bold text-primary transition-colors hover:bg-primary/5">
                <Plus className="size-4" aria-hidden /> Add wallet
              </button>
            )}
          </section>

          <div className="flex flex-col gap-2 border border-border bg-secondary/30 p-3">
            <div className="flex justify-between gap-3 text-sm">
              <span className="text-muted-foreground">Total transfer</span>
              <span className="font-bold tabular-nums">{compactAmount(total, token.decimals)} {token.symbol}</span>
            </div>
            <div className="flex justify-between gap-3 text-xs">
              <span className="text-muted-foreground">Available</span>
              <span className="tabular-nums">{token.balance === null ? (reading ? "Reading…" : "Unavailable") : `${compactAmount(token.balance, token.decimals)} ${token.symbol}`}</span>
            </div>
            {exceedsBalance && <p className="text-xs text-destructive">The total is more than this wallet&apos;s available balance.</p>}
            {!hasNativeFee && activeBalances && <p className="text-xs text-destructive">This wallet needs a little SOL for network fees.</p>}
            {duplicateRecipients && <p className="text-xs text-destructive">Each recipient address must be unique.</p>}
            {token.mint && <p className="text-xs leading-relaxed text-muted-foreground">A new token account at a recipient may also require a small SOL rent deposit.</p>}
          </div>

          <label className="flex cursor-not-allowed items-center gap-2.5 border border-border px-3 py-2.5 opacity-70">
            <input type="checkbox" disabled checked={false} readOnly className="size-4 accent-primary" />
            <LockKeyhole className="size-4 text-muted-foreground" aria-hidden />
            <span className="flex-1 text-sm font-bold">Privacy transfer</span>
            <span className="border border-border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-muted-foreground">Coming soon</span>
          </label>

          <TransferSigner source={source} signer={signer} wallets={wallets} onConnect={connect} onDisconnect={disconnect} />
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={onClose} className="inline-flex h-11 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary">Cancel</button>
            <button type="button" disabled={!canReview} onClick={() => { setError(null); setStep("review"); }} className="cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-6 text-sm font-bold disabled:opacity-60">
              Review transfer <ArrowRight className="size-4" aria-hidden />
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-3 border border-primary/30 bg-primary/5 p-4">
            <div className="flex items-start justify-between gap-3">
              <span className="text-sm text-muted-foreground">From</span>
              <span className="text-right text-sm font-bold">{source?.label}<span className="block font-mono text-xs font-normal text-muted-foreground">{source?.wallet.slice(0, 8)}…{source?.wallet.slice(-4)}</span></span>
            </div>
            <div className="flex items-start justify-between gap-3">
              <span className="text-sm text-muted-foreground">Asset</span>
              <span className="text-sm font-bold">{token.symbol}<span className="block text-xs font-normal text-muted-foreground">{token.name}</span></span>
            </div>
            <div className="h-px bg-border" />
            {recipients.map((recipient, index) => (
              <div key={recipient.id} className="flex items-start justify-between gap-3 text-sm">
                <span className="text-muted-foreground">Wallet {index + 1}<span className="block max-w-56 break-all font-mono text-[10px]">{recipient.to}</span></span>
                <span className="shrink-0 text-right font-bold tabular-nums">{recipient.amount} {token.symbol}</span>
              </div>
            ))}
            <div className="flex justify-between border-t border-border pt-3 text-sm font-bold">
              <span>Total</span><span className="tabular-nums">{compactAmount(total, token.decimals)} {token.symbol}</span>
            </div>
          </div>
          <p className="text-xs leading-relaxed text-muted-foreground">All recipients are included in one transaction. Your wallet will show the transaction for approval; it can be cancelled before signing.</p>
          <TransferSigner source={source} signer={signer} wallets={wallets} onConnect={connect} onDisconnect={disconnect} />
          {error && <p className="text-sm text-destructive">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setStep("form")} disabled={busy} className="inline-flex h-11 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary disabled:opacity-60">Back</button>
            <button type="button" onClick={() => void send()} disabled={busy || !signerMatches || !canReview} className="cut-btn cut-btn-solid inline-flex h-11 items-center gap-2 px-6 text-sm font-bold disabled:opacity-60">
              {busy ? <MarkLoader className="size-4" /> : <ArrowDownToLine className="size-4" aria-hidden />}
              {busy ? "Transferring…" : "Confirm & transfer"}
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}

function TransferPicker({ value, onChange, options, placeholder, searchable = false }: { value: string; onChange: (value: string) => void; options: { id: string; title: string; detail: string; icon?: typeof Wallet }[]; placeholder: string; searchable?: boolean }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const selected = options.find((option) => option.id === value);
  const SelectedIcon = selected?.icon;
  const filtered = options.filter((option) => `${option.title} ${option.detail}`.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <Popover open={open} onOpenChange={(next) => { setOpen(next); if (!next) setQuery(""); }}>
      <PopoverTrigger asChild>
        <button type="button" aria-haspopup="listbox" aria-expanded={open} className="flex h-10 w-full min-w-0 items-center justify-between gap-2 border border-input bg-background/40 px-3 text-left text-sm transition-colors hover:border-primary/50 focus-visible:outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50">
          <span className="flex min-w-0 items-center gap-2">
            {SelectedIcon && <SelectedIcon className="size-4 shrink-0 text-primary" aria-hidden />}
            <span className="truncate font-bold">{selected?.title ?? placeholder}</span>
            {selected && <span className="truncate text-xs text-muted-foreground">{selected.detail}</span>}
          </span>
          <ChevronDown className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(25rem,calc(100vw-2.5rem))] gap-0 rounded-none border border-border bg-popover p-0 shadow-lg ring-0">
        {searchable && (
          <div className="flex items-center gap-2 border-b border-border px-3">
            <Search className="size-4 text-muted-foreground" aria-hidden />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search tokens" aria-label="Search tokens" autoComplete="off" className="h-10 min-w-0 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
          </div>
        )}
        <div role="listbox" className="max-h-64 overflow-y-auto p-1">
          {filtered.length === 0 ? <p className="px-3 py-4 text-sm text-muted-foreground">No matches.</p> : filtered.map((option) => {
            const Icon = option.icon;
            return (
              <button key={option.id} type="button" role="option" aria-selected={option.id === value} onClick={() => { onChange(option.id); setOpen(false); setQuery(""); }} className={cn("flex w-full items-center gap-2 px-3 py-2 text-left transition-colors hover:bg-secondary", option.id === value && "bg-secondary")}>
                {Icon ? <Icon className="size-4 shrink-0 text-primary" aria-hidden /> : <span className="size-4 shrink-0" />}
                <span className="min-w-0 flex-1 truncate text-sm font-bold">{option.title}</span>
                <span className="max-w-[60%] truncate text-right text-xs text-muted-foreground">{option.detail}</span>
                {option.id === value && <Check className="size-3.5 shrink-0 text-primary" aria-hidden />}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
}

function SavedWalletPicker({ wallets, onPick }: { wallets: PublicWatch[]; onPick: (wallet: PublicWatch) => void }) {
  const [open, setOpen] = useState(false);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button type="button" aria-expanded={open} className="inline-flex h-10 shrink-0 items-center gap-1.5 border border-border px-2.5 text-xs font-bold text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground">
          <Wallet className="size-3.5" aria-hidden /> Saved
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-[min(20rem,calc(100vw-2.5rem))] gap-0 rounded-none border border-border bg-popover p-1 shadow-lg ring-0">
        <p className="px-3 py-2 text-xs font-bold text-muted-foreground">Choose a saved Solana wallet</p>
        {wallets.length === 0 ? <p className="px-3 py-3 text-sm text-muted-foreground">No other saved wallets yet.</p> : wallets.map((wallet) => (
          <button key={wallet.id} type="button" onClick={() => { onPick(wallet); setOpen(false); }} className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm transition-colors hover:bg-secondary">
            <span className="min-w-0 truncate font-bold">{wallet.name || walletLabel(wallet)}</span>
            <span className="shrink-0 font-mono text-[10px] text-muted-foreground">{wallet.wallet.slice(0, 5)}…{wallet.wallet.slice(-4)}</span>
          </button>
        ))}
      </PopoverContent>
    </Popover>
  );
}

function TransferSigner({ source, signer, wallets, onConnect, onDisconnect }: { source?: TransferSource; signer: ReturnType<typeof useSigningWallet>["signer"]; wallets: ReturnType<typeof useWallets>["wallets"]; onConnect: ReturnType<typeof useSigningWallet>["connect"]; onDisconnect: ReturnType<typeof useSigningWallet>["disconnect"] }) {
  const matches = Boolean(source && signer?.address === source.wallet);
  return (
    <div className={cn("flex flex-col gap-2 border p-3", matches ? "border-primary/30 bg-primary/5" : "border-border")}>
      {matches ? (
        <div className="flex items-center justify-between gap-3 text-sm">
          <span className="flex items-center gap-2"><Check className="size-4 text-primary" aria-hidden /> Signing from <strong className="font-mono">{source?.wallet.slice(0, 8)}…{source?.wallet.slice(-4)}</strong></span>
          <button type="button" onClick={onDisconnect} className="text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground">Disconnect</button>
        </div>
      ) : (
        <>
          <p className="text-sm font-bold">Connect the selected source wallet to continue.</p>
          {signer && <p className="text-xs text-muted-foreground">Currently connected: {signer.address.slice(0, 8)}…{signer.address.slice(-4)}</p>}
          {wallets.length === 0 ? <p className="text-xs text-muted-foreground">No Solana wallet found in this browser.</p> : wallets.map((wallet) => (
            <button key={wallet.id} type="button" onClick={() => void onConnect(wallet)} className="flex h-9 items-center gap-2 border border-border px-3 text-left text-sm font-bold transition-colors hover:border-primary/50">
              {wallet.icon ? <Image src={wallet.icon} alt="" width={20} height={20} unoptimized className="size-5" /> : <Wallet className="size-4" aria-hidden />}
              {wallet.label}
            </button>
          ))}
        </>
      )}
    </div>
  );
}


/** A number box with its unit joined to the end of it, no gap between them. */
function UnitField({ label, value, onChange, unit, placeholder, disabled = false }: { label: string; value: string; onChange: (v: string) => void; unit: string; placeholder: string; disabled?: boolean }) {
  return (
    <div className={cn("flex h-10 w-36 shrink-0 transition-opacity", disabled && "pointer-events-none opacity-40")}>
      <Input inputMode="decimal" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} disabled={disabled} className="h-full min-w-0 flex-1 rounded-none text-right tabular-nums" />
      <span className="grid min-w-12 place-items-center border border-l-0 border-input bg-background/60 px-2 text-xs font-bold text-muted-foreground">{unit}</span>
    </div>
  );
}

/** One rule as a card: what it is and what it does in plain words, an on and off switch, and the number to set. An off rule keeps its number, greyed, so turning it on again brings it back. */
function RuleCard({ icon: Icon, title, text, on, onToggle, children, invalid }: { icon: typeof Target; title: string; text: string; on: boolean; onToggle: (on: boolean) => void; children: React.ReactNode; invalid?: boolean }) {
  return (
    <div className={cn("flex flex-col gap-4 border p-4 transition-colors duration-300", on ? "border-primary/40 bg-primary/5" : "border-border bg-background/40")}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 gap-3">
          <div className={cn("grid size-9 shrink-0 place-items-center border transition-colors duration-300", on ? "border-primary/40 bg-primary/10 text-primary" : "border-border text-muted-foreground")}>
            <Icon className="size-4" strokeWidth={1.75} aria-hidden />
          </div>
          <div className="flex min-w-0 flex-col gap-0.5">
            <h4 className="text-sm font-bold">{title}</h4>
            <p className="text-xs leading-relaxed text-muted-foreground">{text}</p>
          </div>
        </div>
        <Toggle on={on} onChange={onToggle} label={`${title} ${on ? "on" : "off"}`} className="mt-1" />
      </div>
      <div className="flex flex-col gap-1.5">{children}</div>
      {invalid && <p className="-mt-2 text-xs font-bold text-destructive">Enter a number above 0.</p>}
    </div>
  );
}

const Group = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="flex flex-col gap-3">
    <h3 className="text-xs font-bold text-muted-foreground">{title}</h3>
    {children}
  </div>
);

const FieldLine = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex items-center gap-3">
    <span className="w-20 shrink-0 text-xs text-muted-foreground">{label}</span>
    {children}
  </div>
);

/** What a switched-on rule starts with, until the person types their own number. */
const STARTS = { stop: "30", giveBack: "40", target: "2", loss: "1" };

/** Your rules. They are yours: the CoTrader tells you when one is met, once, and never sells for you. Each has a switch; saved with the button, and only valid numbers are kept by the server. */
export function RulesForm({ watch, onSaved }: { watch: PublicWatch; onSaved: () => void }) {
  const r = watch.rules;
  const [vals, setVals] = useState({ stop: toText(r.stopAlertPct), giveBack: toText(r.giveBackPct), target: toText(r.dailyTarget), loss: toText(r.dailyMaxLoss) });
  const [on, setOn] = useState({ stop: r.stopAlertPct !== undefined, giveBack: r.giveBackPct !== undefined, target: r.dailyTarget !== undefined, loss: r.dailyMaxLoss !== undefined, trims: Boolean(r.trims && r.trims.length) });
  const [trims, setTrims] = useState<{ at: string; sell: string }[]>(() => (r.trims && r.trims.length ? r.trims.map((t) => ({ at: String(t.atGainPct), sell: String(t.sellPct) })) : []));
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [dirty, setDirty] = useState(false);
  const touch = () => {
    setSaved(false);
    setDirty(true);
  };
  const setVal = (k: keyof typeof vals) => (v: string) => {
    setVals((x) => ({ ...x, [k]: v }));
    touch();
  };
  const toggle = (k: keyof typeof STARTS) => (next: boolean) => {
    setOn((x) => ({ ...x, [k]: next }));
    if (next && !valid(vals[k])) setVals((x) => ({ ...x, [k]: STARTS[k] }));
    touch();
  };
  const toggleTrims = (next: boolean) => {
    setOn((x) => ({ ...x, trims: next }));
    if (next && trims.length === 0) setTrims([{ at: "100", sell: "50" }]);
    touch();
  };
  const setTrim = (i: number, patch: Partial<{ at: string; sell: string }>) => {
    setTrims((x) => x.map((y, j) => (j === i ? { ...y, ...patch } : y)));
    touch();
  };

  const bad = (k: keyof typeof STARTS) => on[k] && !valid(vals[k]);
  const trimsBad = on.trims && !trims.some((t) => valid(t.at) && valid(t.sell));
  const blocked = bad("stop") || bad("giveBack") || bad("target") || bad("loss") || trimsBad;

  async function save() {
    setSaving(true);
    setSaved(false);
    const rules: Rules = {
      stopAlertPct: on.stop ? toNumber(vals.stop) : undefined,
      giveBackPct: on.giveBack ? toNumber(vals.giveBack) : undefined,
      dailyTarget: on.target ? toNumber(vals.target) : undefined,
      dailyMaxLoss: on.loss ? toNumber(vals.loss) : undefined,
      trims: on.trims ? trims.filter((t) => valid(t.at) && valid(t.sell)).map((t) => ({ atGainPct: Number(t.at), sellPct: Number(t.sell) })) : [],
    };
    try {
      await fetch("/api/watch/rules", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: watch.id, rules }) });
      setSaved(true);
      setDirty(false);
      onSaved();
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-6 pt-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!blocked) void save();
      }}
    >

      <Group title="Alerts on each token">
        <div className="grid gap-3 lg:grid-cols-2">
          <RuleCard icon={TrendingDown} title="Stop alert" text="Tell me when a token is down this much from what I put in." on={on.stop} onToggle={toggle("stop")} invalid={bad("stop")}>
            <FieldLine label="Down by">
              <UnitField label="Stop alert (%)" value={vals.stop} onChange={setVal("stop")} unit="%" placeholder="30" disabled={!on.stop} />
            </FieldLine>
          </RuleCard>
          <RuleCard icon={ArrowDownRight} title="Give-back alert" text="Tell me when a token falls this far from its best profit." on={on.giveBack} onToggle={toggle("giveBack")} invalid={bad("giveBack")}>
            <FieldLine label="Falls by">
              <UnitField label="Give-back alert (%)" value={vals.giveBack} onChange={setVal("giveBack")} unit="%" placeholder="40" disabled={!on.giveBack} />
            </FieldLine>
          </RuleCard>
        </div>
      </Group>

      <Group title="Limits for the day">
        <div className="grid gap-3 lg:grid-cols-2">
          <RuleCard icon={Target} title="Daily profit target" text="Tell me when today's result reaches this." on={on.target} onToggle={toggle("target")} invalid={bad("target")}>
            <FieldLine label="Reaches">
              <UnitField label={`Daily profit target (${watch.unit})`} value={vals.target} onChange={setVal("target")} unit={watch.unit} placeholder="2" disabled={!on.target} />
            </FieldLine>
          </RuleCard>
          <RuleCard icon={ShieldAlert} title="Daily loss limit" text="Tell me when today's loss reaches this." on={on.loss} onToggle={toggle("loss")} invalid={bad("loss")}>
            <FieldLine label="Reaches">
              <UnitField label={`Daily loss limit (${watch.unit})`} value={vals.loss} onChange={setVal("loss")} unit={watch.unit} placeholder="1" disabled={!on.loss} />
            </FieldLine>
          </RuleCard>
        </div>
      </Group>

      <Group title="Taking profit">
        <RuleCard icon={Scissors} title="Trim plan" text="Take profit in steps. Tell me when a token reaches a gain, and how much of it I planned to sell." on={on.trims} onToggle={toggleTrims} invalid={trimsBad}>
          <div className={cn("flex flex-col gap-3 transition-opacity", !on.trims && "pointer-events-none opacity-40")}>
            {trims.length === 0 && <p className="text-xs text-muted-foreground">No levels yet.</p>}
            {trims.map((t, i) => (
              <div key={i} className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
                <div className="flex items-center gap-3">
                  <span className="w-20 shrink-0 text-xs text-muted-foreground">{i === 0 ? "At gain" : "Then at"}</span>
                  <UnitField label="At gain (%)" value={t.at} onChange={(v) => setTrim(i, { at: v })} unit="%" placeholder="100" disabled={!on.trims} />
                </div>
                <div className="flex items-center gap-3">
                  <span className="w-20 shrink-0 text-xs text-muted-foreground sm:w-auto">Sell</span>
                  <UnitField label="Sell (%)" value={t.sell} onChange={(v) => setTrim(i, { sell: v })} unit="%" placeholder="50" disabled={!on.trims} />
                </div>
                <button
                  type="button"
                  aria-label="Remove this level"
                  onClick={() => {
                    setTrims((x) => x.filter((_, j) => j !== i));
                    touch();
                  }}
                  className="ml-auto grid size-8 place-items-center text-muted-foreground transition-colors hover:text-destructive"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </div>
            ))}
            {trims.length < 3 && (
              <button
                type="button"
                onClick={() => {
                  setTrims((x) => [...x, { at: "", sell: "" }]);
                  touch();
                }}
                className="w-fit text-sm font-bold underline underline-offset-4 hover:text-primary"
              >
                {trims.length === 0 ? "Add a level" : "Add another level"}
              </button>
            )}
          </div>
        </RuleCard>
      </Group>

      <div className="flex items-center justify-between gap-4 border-t border-border pt-4">
        <span className={cn("text-sm", saved ? "text-primary" : blocked ? "text-destructive" : "text-muted-foreground")}>{saved ? "Saved" : blocked ? "Fix the numbers marked above" : dirty ? "You have unsaved changes" : "Nothing changed"}</span>
        <button type="submit" disabled={saving || !dirty || blocked} className="cut-btn cut-btn-solid inline-flex h-10 items-center gap-2 px-6 text-sm font-bold disabled:opacity-50">
          {saving && <MarkLoader className="size-4" />}
          Save rules
        </button>
      </div>
    </form>
  );
}

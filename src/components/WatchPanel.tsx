"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AddWalletDialog } from "@/components/AddWalletDialog";
import { DepositDialog } from "@/components/DepositDialog";
import { EvmTransferDialog } from "@/components/EvmTransferDialog";
import { SOL_TOKEN, TransferDialog } from "@/components/TransferDialog";
import { useDepositWallets } from "@/components/useDepositWallets";
import { ConnectButton } from "@/components/ConnectButton";
import { EmptyState, Pill, StatTile, Toggle } from "@/components/kit/kit";
import { Modal } from "@/components/kit/Modal";
import { PresetBar } from "@/components/rules/PresetBar";
import { cleanSpot, SPOT_PRESETS, SPOT_PRESETS_KEY } from "@/lib/rules/presets.ts";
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
import { useMe } from "@/components/useMe";
import { useAgo } from "@/components/useAgo";
import type { Rules } from "@/lib/cotrader/rules.ts";
import { DOC_PAGES, recapUrl } from "@/lib/links.ts";
import { MAX_NAME_LENGTH, walletLabel } from "@/lib/watch/name.ts";
import { ArrowDownToLine, Send, QrCode, ArrowDownRight, ArrowDown, ArrowUp, GripVertical, ArrowLeftRight, Trash2, Clapperboard, Layers, EyeOff, Search, SlidersHorizontal, Maximize2, Minimize2, MoreHorizontal, Pencil, ChevronDown, Check, Copy, Plus, RefreshCw, Scissors, ShieldAlert, Target, TrendingDown, UserMinus, Wallet, X, Eye } from "lucide-react";
import { NATIVE, nativeAndStable, walletValue } from "@/lib/displayMoney.ts";
import { addressUrl, chainOf, type ChainId } from "@/lib/chain/chains.ts";
import type { PublicWatch } from "@/lib/watch/public.ts";
import { PnlCardDialog, ShareButton } from "@/components/PnlCardDialog";
import { PnlSwitch, usePnlLabel, usePnlView } from "@/components/PnlSwitch";
import { PnlToggle, usePnlRange } from "@/components/PnlToggle";
import { walletCard, type PnlCardData } from "@/lib/pnlCard.ts";
import { WalletOptions } from "@/components/WalletOptions";
import { activeCount, applyView, DEFAULT_VIEW, moveWallet, parseView, type View } from "@/lib/watch/view.ts";
import { cn } from "@/lib/utils";

/** How often the page re-reads what the server has stored, and how often while a wallet is still being read for the first time. */
/** Stands in for a figure that has not been read yet. */
const DASHES = "\u2013\u2013\u2013";
/** A blank line where a figure's small print goes once it is read, so the tiles do not grow when it arrives (the first read, then each refresh). */
const NO_HINT = "\u00a0";
/** A sync that has not answered by now is given up on, so the page never says "Syncing" for ever; the server carries on and the next read shows the result. */
const CHECK_GIVE_UP_MS = 45_000;
const READ_EVERY_MS = 60_000;
const READING_POLL_MS = 5_000;

interface Data {
  watches: PublicWatch[];
  alerts: unknown[];
  max: number;
  /** Wallets that do not count toward the most (the Stryke wallet). */
  free?: string[];
}

const VIEW_KEY = "replay:watch-view";

const offset = () => -new Date().getTimezoneOffset();

/**
 * The CoTrader's watch page: the wallets being watched and your own rules for each (their positions and trades are on the Trades page). The page checks the
 * wallet when it opens and every minute while it stays open (a check reads only what is new); the scheduler and Helius webhooks check it when the page is closed, and
 * alerts reach the person as push notifications.
 */
export function WatchPanel() {
  const t = useTranslations("wallets");
  const c = useTranslations("common");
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
      localStorage.setItem(VIEW_KEY, JSON.stringify({ sort: next.sort, filters: next.filters, hidden: next.hidden, showHidden: next.showHidden, order: next.order }));
    } catch {
      /* not saved; it still applies for now */
    }
  }, []);
  const [dragId, setDragId] = useState<string | null>(null);
  const [openIds, setOpenIds] = useState<string[] | undefined>(undefined);
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));

  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/watch", { cache: "no-store" });
      if (!res.ok) {
        setError(t("loadFailed"));
        return;
      }
      const next = (await res.json()) as Data;
      setData(next);
      setNow(Math.floor(Date.now() / 1000));
    } catch {
      setError(t("loadFailed")); // the next check tries again
    }
  }, [t]);

  const check = useCallback(async () => {
    setChecking(true);
    try {
      const res = await fetch("/api/watch/check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ utcOffsetMinutes: offset() }), signal: AbortSignal.timeout(CHECK_GIVE_UP_MS) });
      const j = (await res.json().catch(() => null)) as { error?: unknown; results?: { error?: unknown }[] } | null;
      if (!res.ok) setError(typeof j?.error === "string" ? j.error : t("syncFailed"));
      else setError(j?.results?.find((r) => typeof r.error === "string")?.error as string | undefined ?? null);
      await load();
    } catch (e) {
      if (e instanceof DOMException && e.name === "TimeoutError") {
        // Slow, not broken: the server is still working, so just read what it has stored so far.
        setError(null);
        await load();
      } else {
        setError(c("noServer"));
      }
    } finally {
      setChecking(false);
    }
  }, [load, t, c]);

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
  const othersList = useMemo(() => (data?.watches ?? []).map((w) => ({ wallet: w.wallet, label: walletLabel(w), chain: w.chain })), [data]);
  /** Puts a wallet at a place in the list as shown, and keeps that as the person's own order. */
  const moveTo = (id: string, to: number) => {
    if (to < 0 || to >= shown.length) return;
    setView({ ...view, sort: "added", order: moveWallet(shown.map((x) => x.id), id, to).concat((data?.watches ?? []).map((x) => x.id).filter((x) => !shown.some((s) => s.id === x))) });
  };
  const hiddenOut = view.showHidden ? 0 : (data?.watches ?? []).filter((w) => view.hidden.includes(w.id)).length;

  if (me === undefined) return <WatchSkeleton />;
  if (me === null) {
    return (
      <section className="flex max-w-xl flex-col gap-4 border border-border bg-secondary p-5 sm:p-6" aria-label={t("signIn")}>
        <h2 className="text-lg font-bold">{t("connectTitle")}</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">{t("connectText")}</p>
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
            title={t("which")}
            action={
              <button type="button" onClick={() => setAdding(true)} className="cut-btn cut-btn-solid mt-1 inline-flex h-11 items-center gap-2 px-6 text-sm font-bold">
                <Plus className="size-4" aria-hidden /> {t("add")}
              </button>
            }
          >
            {t.rich("whichText", {
              link: (x) => (
                <a href={DOC_PAGES.watching} target="_blank" rel="noopener noreferrer" className="whitespace-nowrap font-bold text-foreground underline underline-offset-4 hover:text-primary">
                  {x}
                </a>
              ),
            })}
          </EmptyState>
        </div>
      ) : (
        data !== null && (
          <div className="flex w-full flex-wrap items-center justify-between gap-3 sm:flex-nowrap">
            <div className="flex h-11 min-w-0 basis-full items-center border border-border bg-background/40 transition-colors focus-within:border-primary/60 sm:max-w-80 sm:flex-1 sm:basis-auto">
              <Search className="ml-3 size-4 shrink-0 text-muted-foreground" aria-hidden />
              <Input value={view.query} onChange={(e) => setViewState({ ...view, query: e.target.value })} placeholder={t("searchPlaceholder")} aria-label={t("searchLabel")} className="h-full min-w-0 flex-1 rounded-none border-0 bg-transparent px-2 text-sm shadow-none focus-visible:ring-0" />
              {view.query && (
                <button type="button" onClick={() => setViewState({ ...view, query: "" })} aria-label={c("clearSearch")} className="mr-1 grid size-6 shrink-0 place-items-center text-muted-foreground hover:text-foreground">
                  <X className="size-4" aria-hidden />
                </button>
              )}
              <button type="button" onClick={() => setOptions(true)} aria-label={c("sortFilter")} title={c("sortFilter")} className="relative grid h-full w-11 shrink-0 place-items-center border-l border-border text-muted-foreground transition-colors hover:text-foreground">
                <SlidersHorizontal className="size-4" aria-hidden />
                {activeCount(view) > 0 && <span className="absolute right-1 top-1 grid min-w-4 place-items-center bg-primary px-1 text-[10px] font-bold tabular-nums text-primary-foreground">{activeCount(view)}</span>}
              </button>
            </div>
            <TooltipProvider delayDuration={100}>
              <Tooltip>
                {/* A disabled button gets no pointer events, so the tooltip hangs on the span around it. */}
                <TooltipTrigger asChild>
                  <span tabIndex={data.watches.filter((w) => !data.free?.includes(w.wallet)).length >= data.max ? 0 : -1} className="inline-flex w-full shrink-0 sm:w-auto">
                    <button type="button" onClick={() => setAdding(true)} disabled={data.watches.filter((w) => !data.free?.includes(w.wallet)).length >= data.max} className="cut-btn cut-btn-solid inline-flex h-11 w-full shrink-0 items-center justify-center gap-2 px-5 text-sm font-bold disabled:pointer-events-none disabled:opacity-50 sm:w-auto">
                      <Plus className="size-4" aria-hidden /> {t("add")}
                    </button>
                  </span>
                </TooltipTrigger>
                {data.watches.filter((w) => !data.free?.includes(w.wallet)).length >= data.max && <TooltipContent side="bottom">You can watch up to {data.max} wallets</TooltipContent>}
              </Tooltip>
            </TooltipProvider>
          </div>
        )
      )}

      {data !== null && data.watches.length > 0 && shown.length === 0 && (
        <div className="border border-border">
          <EmptyState icon={Search} title={t("noMatch")}>
            {t.rich(view.query ? "noMatchQuery" : "noMatchFilter", {
              reset: (x) => (
                <button type="button" onClick={() => setView({ ...DEFAULT_VIEW, hidden: view.hidden })} className="font-bold text-foreground underline underline-offset-4 hover:text-primary">
                  {x}
                </button>
              ),
            })}
          </EmptyState>
        </div>
      )}

      {shown.map((w, i) => (
        <div
          key={w.id}
          draggable={dragId === w.id}
          onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", w.id); }}
          onDragOver={(e) => { if (dragId && dragId !== w.id) e.preventDefault(); }}
          onDrop={(e) => { e.preventDefault(); if (dragId) moveTo(dragId, i); setDragId(null); }}
          onDragEnd={() => setDragId(null)}
          className={cn(dragId === w.id && "opacity-50")}
        >
        <WatchCard
          others={othersList}
          watch={w}
          onGrabEnd={() => setDragId(null)}
          onGrab={view.sort === "added" && shown.length > 1 ? () => setDragId(w.id) : undefined}
          onMove={shown.length > 1 ? (d) => moveTo(w.id, i + d) : undefined}
          first={i === 0}
          last={i === shown.length - 1}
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
        </div>
      ))}

      {hiddenOut > 0 && (
        <p className="text-sm text-muted-foreground">
          {t.rich("hiddenWallets", {
            count: hiddenOut,
            show: (x) => (
              <button type="button" onClick={() => setView({ ...view, showHidden: true })} className="font-bold text-foreground underline underline-offset-4 hover:text-primary">
                {x}
              </button>
            ),
          })}
        </p>
      )}

      <WalletOptions open={options} onClose={() => setOptions(false)} view={view} onChange={setView} watches={data?.watches ?? []} />

      <AddWalletDialog open={adding} onClose={() => setAdding(false)} ownWallet={me.account.wallet} replayWallet={me.account.login !== null} taken={(data?.watches ?? []).map((w) => w.name)} watched={(data?.watches ?? []).map((w) => ({ wallet: w.wallet, chain: w.chain }))} onAdded={() => void added()} />
    </div>
  );
}

const RULES_TOTAL = 7;
const rulesOn = (r: Rules) => [r.stopAlertPct, r.giveBackPct, r.dailyTarget, r.dailyMaxLoss].filter((v) => v !== undefined).length + (r.trims && r.trims.length > 0 ? 1 : 0) + (r.depositAlerts !== false ? 1 : 0) + (r.holderAlerts !== false ? 1 : 0);

/** One watched wallet: who it is and whether it is being read, the numbers that matter, then its positions and its rules on two tabs. */
export function WatchCard({ watch, others = [], now, checking, hidden = false, onHide, open, onToggle, onCheck, onStop, onSaved, onGrab, onGrabEnd, onMove, first: isFirst, last: isLast }: { /** The person's wallets, each on its chain, to pick a recipient from when sending (only those on the same chain are offered). */ others?: { wallet: string; label: string; chain: ChainId }[]; /** Starts a drag to rearrange (only while the list is in the person's own order). */ onGrab?: () => void; onGrabEnd?: () => void; /** Moves this wallet up (-1) or down (1). */ onMove?: (by: number) => void; first?: boolean; last?: boolean; watch: PublicWatch; now: number; checking: boolean; /** This wallet is one the person hid (shown only while hidden wallets are shown). */ hidden?: boolean; onHide?: () => void; /** Whether this one is open. Undefined means it cannot be folded (no fold button). */ open?: boolean; onToggle?: () => void; onCheck: () => void; onStop: () => void; onSaved: () => void }) {
  const pnlLabel = usePnlLabel();
  const ago = useAgo();
  const nav = useTranslations("nav");
  const t = useTranslations("wallets");
  const c = useTranslations("common");
  const [confirming, setConfirming] = useState(false);
  const [copied, setCopied] = useState(false);
  const [rulesOpen, setRulesOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState("");
  const [menuOpen, setMenuOpen] = useState(false);
  const [depositing, setDepositing] = useState(false);
  const depositWallets = useDepositWallets();
  const [sending, setSending] = useState(false);
  /** This is a wallet of the person's own, so it is more than watched: the one they connected to sign with, or the one they signed in with (which stays theirs after a reload, when nothing is connected yet). */
  const connected = useSigningWallet().signerFor(watch.wallet) !== null || depositWallets.some((w) => w.address === watch.wallet);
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
  const [pnlView] = usePnlView();
  const showOpen = pnlView === "unrealized";
  /** What the open tokens are worth over what they cost. */
  const unrealizedValue = watch.view.reduce((sum, v) => sum + (v.value === null || v.free ? 0 : v.value - v.cost), 0);
  const pnlValue = showOpen ? unrealizedValue : watch.pnl[pnlRange];
  const pnlFigure = figure(pnlValue, watch.unit);
  /** The wallet's P&L as a card to share: over the window (against what it was worth at the start), or over its open positions (against what they cost). */
  const [card, setCard] = useState<PnlCardData | null>(null);
  const openCost = watch.view.reduce((sum, v) => sum + (v.value === null || v.free ? 0 : v.cost), 0);
  const shareCard = walletCard(
    { label: walletLabel(watch), address: watch.wallet, unit: watch.unit, chain: watch.chain },
    showOpen ? { result: unrealizedValue, base: openCost, view: "open", range: pnlRange } : { result: pnlValue, base: (portfolio ?? 0) - pnlValue, view: "window", range: pnlRange },
    { hide: settings.hideBalances },
  );
  const coinsValue = watch.view.reduce((sum, p) => sum + (p.value ?? 0), 0);
  /** The chain this wallet is on, and where to look it up (null when that chain has no explorer yet). */
  const chain = chainOf(watch.chain);
  /** Sending is offered on Solana and on the EVM chains wallets can send on from here. */
  const canSend = chain.id === "solana" || chain.evmChainId !== null;
  const explorer = addressUrl(chain, watch.wallet);
  /** The explorer's name as people know it (solscan.io), for the tooltip. */
  const explorerHost = explorer ? new URL(explorer).hostname.replace(/^www\./, "") : "";

  function copy() {
    void navigator.clipboard?.writeText(watch.wallet).then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  }

  return (
    <section aria-label={t("walletLabel", { name: walletLabel(watch) })} className={cn("cut-card flex flex-col p-5 transition-opacity sm:p-6", hidden && "opacity-60")}>
      <PnlCardDialog card={card} onClose={() => setCard(null)} />
      <DepositDialog open={depositing} onClose={() => setDepositing(false)} wallets={depositWallets} initial={watch.wallet} chain={watch.chain} />
      {sending && chain.id === "solana" && <TransferDialog open onClose={() => setSending(false)} onDone={() => {}} saved={others.filter((w) => w.chain === "solana" && w.wallet !== watch.wallet)} target={{ ...SOL_TOKEN, wallet: watch.wallet }} pick />}
      {sending && chain.kind === "evm" && <EvmTransferDialog open onClose={() => setSending(false)} from={watch.wallet} chain={watch.chain} held={watch.view.map((p) => p.mint)} saved={others.filter((w) => w.chain === watch.chain && w.wallet.toLowerCase() !== watch.wallet.toLowerCase())} />}
      <div className={cn("flex justify-between gap-x-4 gap-y-4", shut ? "flex-nowrap items-center" : "flex-wrap items-start sm:flex-nowrap")}>
        <div className="flex min-w-0 flex-1 items-center gap-4 sm:flex-initial">
          {onGrab && (
            <button type="button" aria-label={t("drag")} title={t("drag")} onMouseDown={onGrab} onMouseUp={onGrabEnd} className="-ml-2 hidden h-9 w-5 shrink-0 cursor-grab place-items-center text-muted-foreground transition-colors hover:text-foreground active:cursor-grabbing sm:grid">
              <GripVertical className="size-4" aria-hidden />
            </button>
          )}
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
                  <Input autoFocus aria-label={t("nameLabel")} value={draft} maxLength={MAX_NAME_LENGTH} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => e.key === "Escape" && setRenaming(false)} placeholder={t("nameThis")} className="h-9 w-48 rounded-none" />
                  <button type="submit" className="text-sm font-bold underline underline-offset-4 hover:text-primary">
                    {c("save")}
                  </button>
                  <button type="button" onClick={() => setRenaming(false)} className="text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground">
                    {c("cancel")}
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
                  {/* The wallet's icons stay together in one row, however narrow the card: rename, copy the address, the chain (a link to the explorer) and, for a wallet that is only watched, the eye. */}
                  <div className="flex shrink-0 items-center">
                    <button type="button" onClick={() => { setDraft(watch.name); setRenaming(true); }} aria-label={watch.name ? t("renameThis") : t("nameThis")} title={watch.name ? t("rename") : t("nameThis")} className="grid size-6 place-items-center text-muted-foreground transition-colors hover:text-primary sm:size-7">
                      <Pencil className="size-3.5 sm:size-4" aria-hidden />
                    </button>
                <button type="button" onClick={copy} aria-label={t("copyAddress")} className="grid size-6 place-items-center text-muted-foreground transition-colors hover:text-primary sm:size-7">
                  {copied ? <Check className="size-3.5 text-primary sm:size-4" aria-hidden /> : <Copy className="size-3.5 sm:size-4" aria-hidden />}
                </button>
              {/* Which chain this wallet is on, since watches on different chains sit side by side. Where the chain has a block explorer, the icon is the link to the wallet there. */}
              <TooltipProvider delayDuration={100}>
                <Tooltip>
                  <TooltipTrigger asChild>
                    {explorer ? (
                      <a href={explorer} target="_blank" rel="noopener noreferrer" aria-label={t("openOn", { chain: chain.label, host: explorerHost })} className="grid size-7 shrink-0 place-items-center transition-opacity hover:opacity-70 focus-visible:opacity-70">
                        <ChainIcon chain={watch.chain} className="size-3.5 sm:size-4" />
                      </a>
                    ) : (
                      <span role="img" aria-label={t("chainLabel", { chain: chain.label })} className="grid size-7 shrink-0 place-items-center">
                        <ChainIcon chain={watch.chain} className="size-3.5 sm:size-4" />
                      </span>
                    )}
                  </TooltipTrigger>
                  <TooltipContent side="top">{explorer ? t("openOn", { chain: chain.label, host: explorerHost }) : chain.label}</TooltipContent>
                </Tooltip>
              </TooltipProvider>
              {/* A wallet that is only watched: Replay reads it, and cannot make a transaction from it. (Not shown for the wallet the person has connected to sign with.) */}
              {!connected && (
                <TooltipProvider delayDuration={100}>
                  <Tooltip>
                    <TooltipTrigger asChild>
                      <span role="img" aria-label={t("watching")} tabIndex={0} className="grid size-7 shrink-0 place-items-center text-muted-foreground transition-colors hover:text-primary focus-visible:text-primary">
                        <Eye className="size-3.5 sm:size-4" aria-hidden />
                      </span>
                    </TooltipTrigger>
                    <TooltipContent side="top">{t("watchingTip")}</TooltipContent>
                  </Tooltip>
                </TooltipProvider>
              )}
                  </div>
                </>
              )}
            </div>
            {shut && (
              <p className="text-xs text-muted-foreground sm:hidden">
                {portfolio === null ? c("notRead") : fmt(portfolio, watch.unit)}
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
                  {watch.lastError ?? (first ? t("firstRead") : c("synced", { when: ago(watch.checkedAt!, now) }))}
                </span>
              </Marquee>
            </div>
          </div>
        </div>
        {/* All the wallet's actions live in a kebab menu so the header stays clean. */}
        <div className="flex shrink-0 items-center gap-2 sm:gap-4">
          {shut && (
            <span className="hidden text-sm text-muted-foreground sm:block">
              {portfolio === null ? c("notRead") : fmt(portfolio, watch.unit)}
            </span>
          )}
          {/* Only for a wallet the person can use (their Stryke wallet, or the one they connected): a watched wallet is someone else's to receive in. */}
          {connected && (
            <button type="button" onClick={() => setDepositing(true)} className="hidden h-9 shrink-0 items-center gap-2 border border-border px-3 text-sm font-bold transition-colors hover:border-primary/50 sm:inline-flex">
              <QrCode className="size-4 text-primary" aria-hidden /> {c("deposit")}
            </button>
          )}
          {connected && canSend && (
            <button type="button" onClick={() => setSending(true)} className="hidden h-9 shrink-0 items-center gap-2 border border-border px-3 text-sm font-bold transition-colors hover:border-primary/50 xl:inline-flex">
              <Send className="size-4 text-primary" aria-hidden /> {c("transfer")}
            </button>
          )}
          <Popover open={menuOpen} onOpenChange={setMenuOpen}>
            <PopoverTrigger asChild>
              <button type="button" aria-label={t("actions")} title={c("more")} className="grid size-9 shrink-0 place-items-center border border-border text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground focus-visible:outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50">
                <MoreHorizontal className="size-4" aria-hidden />
              </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-56 p-1">
              {/* On a phone the header has no room for the button, so the same action is here. */}
              {connected && (
                <button type="button" onClick={() => { setMenuOpen(false); setDepositing(true); }} className="flex w-full items-center gap-2.5 rounded-sm px-2.5 py-2 text-left text-sm font-bold text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:bg-secondary sm:hidden">
                  <QrCode className="size-4 shrink-0" aria-hidden /> {c("deposit")}
                </button>
              )}
              {connected && canSend && (
                <button type="button" onClick={() => { setMenuOpen(false); setSending(true); }} className="flex w-full items-center gap-2.5 rounded-sm px-2.5 py-2 text-left text-sm font-bold text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:bg-secondary xl:hidden">
                  <Send className="size-4 shrink-0" aria-hidden /> {c("transfer")}
                </button>
              )}
              <Link href={`/wallets?tab=trades&wallet=${watch.id}`} onClick={() => setMenuOpen(false)} className="flex w-full items-center gap-2.5 rounded-sm px-2.5 py-2 text-left text-sm font-bold text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:bg-secondary">
                <ArrowLeftRight className="size-4 shrink-0" aria-hidden /> {nav("trades")}
              </Link>
              {onMove && !isFirst && (
                <button type="button" onClick={() => { setMenuOpen(false); onMove(-1); }} className="flex w-full items-center gap-2.5 rounded-sm px-2.5 py-2 text-left text-sm font-bold text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:bg-secondary">
                  <ArrowUp className="size-4 shrink-0" aria-hidden /> {t("moveUp")}
                </button>
              )}
              {onMove && !isLast && (
                <button type="button" onClick={() => { setMenuOpen(false); onMove(1); }} className="flex w-full items-center gap-2.5 rounded-sm px-2.5 py-2 text-left text-sm font-bold text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:bg-secondary">
                  <ArrowDown className="size-4 shrink-0" aria-hidden /> {t("moveDown")}
                </button>
              )}
              {chain.id === "solana" && (
              <a href={recapUrl(watch.wallet)} target="_blank" rel="noopener noreferrer" onClick={() => setMenuOpen(false)} className="flex w-full items-center gap-2.5 rounded-sm px-2.5 py-2 text-left text-sm font-bold text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:bg-secondary">
                <Clapperboard className="size-4 shrink-0" aria-hidden /> {t("recap")}
                <span className="sr-only">{t("recapSr")}</span>
              </a>
              )}
              <button type="button" onClick={() => { setMenuOpen(false); onCheck(); }} disabled={checking} className="flex w-full items-center gap-2.5 rounded-sm px-2.5 py-2 text-left text-sm font-bold text-foreground transition-colors hover:bg-secondary disabled:opacity-60 focus-visible:outline-none focus-visible:bg-secondary">
                {checking && !first ? <MarkLoader className="size-4" /> : <RefreshCw className="size-4 shrink-0" aria-hidden />} {checking && !first ? c("syncing") : c("sync")}
              </button>
              {onHide && (
                <button type="button" onClick={() => { setMenuOpen(false); onHide(); }} className="flex w-full items-center gap-2.5 rounded-sm px-2.5 py-2 text-left text-sm font-bold text-foreground transition-colors hover:bg-secondary focus-visible:outline-none focus-visible:bg-secondary">
                  {hidden ? <Eye className="size-4 shrink-0" aria-hidden /> : <EyeOff className="size-4 shrink-0" aria-hidden />} {hidden ? c("unhide") : c("hide")}
                </button>
              )}
              <div className="my-1 h-px bg-border" role="separator" />
              <button type="button" onClick={() => { setMenuOpen(false); setConfirming(true); }} className="flex w-full items-center gap-2.5 rounded-sm px-2.5 py-2 text-left text-sm font-bold text-destructive transition-colors hover:bg-destructive/10 focus-visible:outline-none focus-visible:bg-destructive/10">
                <Trash2 className="size-4 shrink-0" aria-hidden /> {t("stopWatching")}
              </button>
            </PopoverContent>
          </Popover>
          {stacked && (
            <button type="button" onClick={onToggle} aria-expanded={open} aria-label={open ? t("collapseThis") : t("expandThis")} title={open ? t("collapse") : t("expand")} className="grid size-9 shrink-0 place-items-center border border-border text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground">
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
        <StatTile icon={Wallet} label={t("portfolio")} loading={first || checking} value={portfolio === null ? (first ? DASHES : c("notRead")) : portfolioFigure.main} hint={[portfolioSub, balance !== null && coinsValue > 0 ? c("inTokens", { amount: fmt(coinsValue, watch.unit) }) : null].filter(Boolean).join(" · ") || NO_HINT} />
        <StatTile icon={Target} label={pnlLabel(pnlView)} action={<PnlSwitch />} corner={<ShareButton onClick={() => shareCard && setCard(shareCard)} disabled={first || shareCard === null} />} controls={<div className="h-5">{!showOpen && <PnlToggle />}</div>} loading={first || checking} hint={first ? NO_HINT : (pnlFigure.sub ?? NO_HINT)} value={first ? DASHES : pnlFigure.main} tone={first || pnlValue === 0 ? undefined : pnlValue > 0 ? "good" : "bad"} />
        <StatTile icon={Layers} label={t("openPositions")} value={watch.view.length} href={`/wallets?tab=trades&wallet=${watch.id}`} />
        <StatTile icon={ShieldAlert} label={t("rulesOn")} value={t("ofTotal", { on, total: RULES_TOTAL })} onPress={() => { setRulesOpen(true); document.getElementById(`rules-${watch.id}`)?.parentElement?.scrollIntoView({ behavior: "smooth", block: "nearest" }); }} />
      </div>

      {/* Rules fold out: a custom fold, not a native one, so it opens by animating its height like the rest. */}
      <div className="flex flex-col border border-border">
        <button type="button" onClick={() => setRulesOpen((o) => !o)} aria-expanded={rulesOpen} aria-controls={`rules-${watch.id}`} className="no-press flex h-12 w-full items-center gap-3 px-4 text-left transition-colors hover:bg-secondary">
          <ShieldAlert className="size-4 shrink-0 text-primary" aria-hidden />
          <span className="text-sm font-bold">{t("rules")}</span>
          <Pill tone={on > 0 ? "good" : "muted"}>{t("ofTotalOn", { on, total: RULES_TOTAL })}</Pill>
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

      <Modal open={confirming} onClose={() => setConfirming(false)} title={t("stopTitle")}>
        <p className="text-sm leading-relaxed text-muted-foreground">
          {t.rich("stopText", { name: () => <span className="font-bold text-foreground" title={watch.wallet}>{walletLabel(watch)}</span> })}
        </p>
        <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
          <button type="button" onClick={() => setConfirming(false)} className="inline-flex h-11 items-center px-3 text-sm font-bold underline underline-offset-4 hover:text-primary">
            {t("keepWatching")}
          </button>
          <button
            type="button"
            onClick={() => {
              setConfirming(false);
              onStop();
            }}
            className="cut-btn cut-btn-danger inline-flex h-11 items-center px-6 text-sm font-bold"
          >
            {t("stopWatching")}
          </button>
        </div>
      </Modal>
    </section>
  );
}

const toText = (n: number | undefined) => (n === undefined ? "" : String(n));
const toNumber = (s: string) => (s.trim() === "" ? undefined : Number(s));
const valid = (v: string) => v.trim() !== "" && Number.isFinite(Number(v)) && Number(v) > 0;

/** A number box with its unit joined to the end of it, no gap between them. */
export function UnitField({ label, value, onChange, unit, placeholder, disabled = false, className }: { label: string; value: string; onChange: (v: string) => void; unit: string; placeholder: string; disabled?: boolean; className?: string }) {
  return (
    <div className={cn("flex h-10 w-36 shrink-0 transition-opacity", disabled && "pointer-events-none opacity-40", className)}>
      <Input inputMode="decimal" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} disabled={disabled} className="h-full min-w-0 flex-1 rounded-none text-right tabular-nums" />
      <span className="grid min-w-12 place-items-center border border-l-0 border-input bg-background/60 px-2 text-xs font-bold text-muted-foreground">{unit}</span>
    </div>
  );
}

/** One rule as a card: what it is and what it does in plain words, an on and off switch, and the number to set. An off rule keeps its number, greyed, so turning it on again brings it back. */
export function RuleCard({ icon: Icon, title, text, on, onToggle, children, invalid }: { icon: typeof Target; title: string; text: string; on: boolean; onToggle: (on: boolean) => void; children?: React.ReactNode; invalid?: boolean }) {
  const tr = useTranslations("rules");
  const c = useTranslations("common");
  return (
    <div className={cn("flex flex-col gap-3 border p-3 transition-colors duration-300 sm:gap-4 sm:p-4", on ? "border-primary/40 bg-primary/5" : "border-border bg-background/40")}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 gap-3">
          <div className={cn("hidden size-9 shrink-0 place-items-center border transition-colors duration-300 sm:grid", on ? "border-primary/40 bg-primary/10 text-primary" : "border-border text-muted-foreground")}>
            <Icon className="size-4" strokeWidth={1.75} aria-hidden />
          </div>
          <div className="flex min-w-0 flex-col gap-0.5">
            <h4 className="text-sm font-bold">{title}</h4>
            <p className="text-xs leading-relaxed text-muted-foreground">{text}</p>
          </div>
        </div>
        <Toggle on={on} onChange={onToggle} label={tr("toggle", { title, state: on ? c("on") : c("off") })} className="mt-1" />
      </div>
      {children && <div className="flex flex-col gap-1.5">{children}</div>}
      {invalid && <p className="-mt-2 text-xs font-bold text-destructive">{tr("aboveZero")}</p>}
    </div>
  );
}

export const Group = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <div className="flex flex-col gap-2 sm:gap-3">
    <h3 className="text-xs font-bold text-muted-foreground">{title}</h3>
    {children}
  </div>
);

export const FieldLine = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex items-center gap-3">
    <span className="w-16 shrink-0 text-xs text-muted-foreground sm:w-20">{label}</span>
    {children}
  </div>
);

/** What a switched-on rule starts with, until the person types their own number. */
const STARTS = { stop: "30", giveBack: "40", target: "2", loss: "1" };

/** Your rules. They are yours: the CoTrader tells you when one is met, once, and never sells for you. Each has a switch; saved with the button, and only valid numbers are kept by the server. */
export function RulesForm({ watch, onSaved }: { watch: PublicWatch; onSaved: () => void }) {
  return (
    <RulesEditor
      rules={watch.rules}
      unit={watch.unit}
      save={async (rules) => {
        await fetch("/api/watch/rules", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: watch.id, rules }) });
        onSaved();
      }}
    />
  );
}

/**
 * The rules as a form, for any place that keeps rules: a watched wallet (saved on the server) or the demo account (saved in this browser). `daily` and `deposit` leave out the
 * limits for the day and the deposit alert where the place has no such thing.
 */
export function RulesEditor({ rules: r, unit, save: store, daily = true, deposit = true }: { rules: Rules; unit: string; save: (rules: Rules) => Promise<void>; daily?: boolean; deposit?: boolean }) {
  const tr = useTranslations("rules");
  const c = useTranslations("common");
  const [vals, setVals] = useState({ stop: toText(r.stopAlertPct), giveBack: toText(r.giveBackPct), target: toText(r.dailyTarget), loss: toText(r.dailyMaxLoss) });
  const [on, setOn] = useState({ stop: r.stopAlertPct !== undefined, giveBack: r.giveBackPct !== undefined, target: r.dailyTarget !== undefined, loss: r.dailyMaxLoss !== undefined, trims: Boolean(r.trims && r.trims.length), deposit: r.depositAlerts !== false, holder: r.holderAlerts !== false });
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
  const toggleDeposit = (next: boolean) => {
    setOn((x) => ({ ...x, deposit: next }));
    touch();
  };
  const toggleHolder = (next: boolean) => {
    setOn((x) => ({ ...x, holder: next }));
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

  /** The rules as the form has them now (only valid numbers). The limits for the day and the deposit alert are left out where the place has none. */
  const build = (): Rules => ({
    stopAlertPct: on.stop ? toNumber(vals.stop) : undefined,
    giveBackPct: on.giveBack ? toNumber(vals.giveBack) : undefined,
    ...(daily ? { dailyTarget: on.target ? toNumber(vals.target) : undefined, dailyMaxLoss: on.loss ? toNumber(vals.loss) : undefined } : {}),
    ...(deposit ? { depositAlerts: on.deposit, holderAlerts: on.holder } : {}),
    trims: on.trims ? trims.filter((t) => valid(t.at) && valid(t.sell)).map((t) => ({ atGainPct: Number(t.at), sellPct: Number(t.sell) })) : [],
  });

  /** A preset fills the form: the rules for each token always, the limits for the day and the deposit alert only when the preset has them. Nothing is saved until the person saves. */
  const applyPreset = (p: Rules) => {
    setOn((x) => ({ ...x, stop: p.stopAlertPct !== undefined, giveBack: p.giveBackPct !== undefined, trims: Boolean(p.trims && p.trims.length), ...(p.dailyTarget !== undefined ? { target: true } : {}), ...(p.dailyMaxLoss !== undefined ? { loss: true } : {}), ...(p.depositAlerts !== undefined ? { deposit: p.depositAlerts } : {}), ...(p.holderAlerts !== undefined ? { holder: p.holderAlerts } : {}) }));
    setVals((x) => ({ stop: p.stopAlertPct !== undefined ? String(p.stopAlertPct) : x.stop, giveBack: p.giveBackPct !== undefined ? String(p.giveBackPct) : x.giveBack, target: p.dailyTarget !== undefined ? String(p.dailyTarget) : x.target, loss: p.dailyMaxLoss !== undefined ? String(p.dailyMaxLoss) : x.loss }));
    setTrims(p.trims && p.trims.length ? p.trims.map((t) => ({ at: String(t.atGainPct), sell: String(t.sellPct) })) : []);
    touch();
  };

  async function save() {
    setSaving(true);
    setSaved(false);
    const rules = build();
    try {
      await store(rules);
      setSaved(true);
      setDirty(false);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      className="flex flex-col gap-4 pt-2 sm:gap-6 sm:pt-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (!blocked) void save();
      }}
    >

      <Group title={tr("preset")}>
        <PresetBar kind="spot" storeKey={SPOT_PRESETS_KEY} builtins={SPOT_PRESETS} clean={cleanSpot} current={build} onApply={applyPreset} />
      </Group>

      <Group title={tr("perToken")}>
        <div className="grid gap-3 lg:grid-cols-2">
          <RuleCard icon={TrendingDown} title={tr("stop")} text={tr("stopText")} on={on.stop} onToggle={toggle("stop")} invalid={bad("stop")}>
            <FieldLine label={tr("downBy")}>
              <UnitField label={tr("withUnit", { name: tr("stop"), unit: "%" })} value={vals.stop} onChange={setVal("stop")} unit="%" placeholder="30" disabled={!on.stop} />
            </FieldLine>
          </RuleCard>
          <RuleCard icon={ArrowDownRight} title={tr("giveBack")} text={tr("giveBackText")} on={on.giveBack} onToggle={toggle("giveBack")} invalid={bad("giveBack")}>
            <FieldLine label={tr("fallsBy")}>
              <UnitField label={tr("withUnit", { name: tr("giveBack"), unit: "%" })} value={vals.giveBack} onChange={setVal("giveBack")} unit="%" placeholder="40" disabled={!on.giveBack} />
            </FieldLine>
          </RuleCard>
        </div>
      </Group>

      {daily && (
      <Group title={tr("dayLimits")}>
        <div className="grid gap-3 lg:grid-cols-2">
          <RuleCard icon={Target} title={tr("target")} text={tr("targetText")} on={on.target} onToggle={toggle("target")} invalid={bad("target")}>
            <FieldLine label={tr("reaches")}>
              <UnitField label={tr("withUnit", { name: tr("target"), unit })} value={vals.target} onChange={setVal("target")} unit={unit} placeholder="2" disabled={!on.target} />
            </FieldLine>
          </RuleCard>
          <RuleCard icon={ShieldAlert} title={tr("loss")} text={tr("lossText")} on={on.loss} onToggle={toggle("loss")} invalid={bad("loss")}>
            <FieldLine label={tr("reaches")}>
              <UnitField label={tr("withUnit", { name: tr("loss"), unit })} value={vals.loss} onChange={setVal("loss")} unit={unit} placeholder="1" disabled={!on.loss} />
            </FieldLine>
          </RuleCard>
        </div>
      </Group>

      )}

      {deposit && (
      <Group title={tr("moneyIn")}>
        <RuleCard icon={ArrowDownToLine} title={tr("depositAlert")} text={tr("depositText")} on={on.deposit} onToggle={toggleDeposit} />
        <RuleCard icon={UserMinus} title={tr("holderAlert")} text={tr("holderText")} on={on.holder} onToggle={toggleHolder} />
      </Group>
      )}

      <Group title={tr("takingProfit")}>
        <RuleCard icon={Scissors} title={tr("trim")} text={tr("trimText")} on={on.trims} onToggle={toggleTrims} invalid={trimsBad}>
          <div className={cn("flex flex-col gap-3 transition-opacity", !on.trims && "pointer-events-none opacity-40")}>
            {trims.length === 0 && <p className="text-xs text-muted-foreground">{tr("noLevels")}</p>}
            {trims.map((t, i) => (
              // On a phone a level is one row: the gain and the share sold side by side, each with its name above, and the cross at the end.
              <div key={i} className="grid grid-cols-[1fr_1fr_auto] items-end gap-x-2 gap-y-2 text-sm sm:flex sm:flex-wrap sm:items-center sm:gap-x-4">
                <div className="flex min-w-0 flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
                  <span className="text-xs text-muted-foreground sm:w-20 sm:shrink-0">{i === 0 ? tr("atGain") : tr("thenAt")}</span>
                  <UnitField label={tr("withUnit", { name: tr("atGain"), unit: "%" })} value={t.at} onChange={(v) => setTrim(i, { at: v })} unit="%" placeholder="100" disabled={!on.trims} className="w-full sm:w-36" />
                </div>
                <div className="flex min-w-0 flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
                  <span className="text-xs text-muted-foreground">{tr("sell")}</span>
                  <UnitField label={tr("withUnit", { name: tr("sell"), unit: "%" })} value={t.sell} onChange={(v) => setTrim(i, { sell: v })} unit="%" placeholder="50" disabled={!on.trims} className="w-full sm:w-36" />
                </div>
                <button
                  type="button"
                  aria-label={tr("removeLevel")}
                  onClick={() => {
                    setTrims((x) => x.filter((_, j) => j !== i));
                    touch();
                  }}
                  className="grid size-10 place-items-center text-muted-foreground transition-colors hover:text-destructive sm:ml-auto sm:size-8"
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
                {trims.length === 0 ? tr("addLevel") : tr("addAnother")}
              </button>
            )}
          </div>
        </RuleCard>
      </Group>

      <div className="flex items-center justify-between gap-4 border-t border-border pt-4">
        <span className={cn("text-sm", saved ? "text-primary" : blocked ? "text-destructive" : "text-muted-foreground")}>{saved ? c("saved") : blocked ? tr("fix") : dirty ? tr("unsaved") : tr("unchanged")}</span>
        <button type="submit" disabled={saving || !dirty || blocked} className="cut-btn cut-btn-solid inline-flex h-10 items-center gap-2 px-6 text-sm font-bold disabled:opacity-50">
          {saving && <MarkLoader className="size-4" />}
          {tr("saveRules")}
        </button>
      </div>
    </form>
  );
}

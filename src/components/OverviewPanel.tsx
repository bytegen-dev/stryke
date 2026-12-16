"use client";

import { openCreateAgent } from "@/components/CreateAgent";
import { addPerps, jupiterFigures, type PerpsFigures } from "@/lib/perps/overviewSummary.ts";
import { demoWindows } from "@/lib/paper/windows.ts";
import { paperTokenHref } from "@/lib/paper/link.ts";
import { useDemoMode } from "@/components/demo/demoMode";
import { usePaperPerps } from "@/components/perps/usePaperPerps";
import { usePredict } from "@/components/predict/usePredict";
import type { ChainId } from "@/lib/chain/chains.ts";
import { PaperSearchDialog } from "@/components/paper/PaperSearch";
import { BellRing, Bot, Check, ChevronLeft, ChevronRight, Layers, MessagesSquare, Plus, Radar, Target, Wallet } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { AGENT_EVENT, AGENT_PROFILE_EVENT, useOpenChats } from "@/components/AgentChat";
import { AgentLogo } from "@/components/AgentLogo";
import { CadetBanner } from "@/components/CadetBanner";
import { AlertList } from "@/components/AlertsPanel";
import { CyclingIcon } from "@/components/kit/CyclingIcon";
import { EmptyState, Pill, Section, SplitStatTile, StatTile } from "@/components/kit/kit";
import { OverviewSkeleton } from "@/components/skeletons";
import { useFigure, useMoney, useNativeUsd, useSettings } from "@/components/SettingsProvider";
import { PerpsLogo } from "@/components/perps/PerpsLogo";
import { useJupiterWallet } from "@/components/perps/useJupiterWallet";
import { PnlSwitch, usePnlLabel, usePnlView } from "@/components/PnlSwitch";
import { DashboardFunds } from "@/components/DashboardFunds";
import { PnlToggle, usePnlRange } from "@/components/PnlToggle";
import { PnlCardDialog } from "@/components/PnlCardDialog";
import { PositionMenu } from "@/components/PositionMenu";
import { PositionRows } from "@/components/PositionRows";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { TradeDialog, type TradeToken } from "@/components/TradeDialog";
import { tokenHref } from "@/lib/tokens/href.ts";
import { useDemoBriefs } from "@/components/paper/useDemoBriefs";
import { positionCard, type PnlCardData } from "@/lib/pnlCard.ts";
import { SyncButton } from "@/components/SyncButton";
import { SignInGate } from "@/components/SignInGate";
import { useMe } from "@/components/useMe";
import { useWatchData, type WatchData } from "@/components/useWatchData";
import { isDust } from "@/lib/watch/tradesView.ts";
import { usePerpsWallet } from "@/lib/perps/wallet.ts";
import type { LiveAccountView } from "@/lib/perps/live.ts";
import type { PerpPnl } from "@/lib/perps/hyperliquid.ts";
import type { LivePosition as PredictPosition } from "@/lib/predict/live.ts";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { useAgo } from "@/components/useAgo";
import type { Agent } from "@/lib/agent/profile.ts";
import { cn } from "@/lib/utils";
import { pushToast } from "@/lib/toasts.ts";
import { NATIVE, nativeAndStable, usdWorth, walletValue } from "@/lib/displayMoney.ts";
import type { Unit } from "@/lib/cotrader/rules.ts";
import { AnimatedHeight, NearRulesSection, TrendingSection } from "@/components/OverviewExtras";
import { hasMeasurableRules, nearRules } from "@/lib/watch/overview.ts";

/** The person's CoTraders, or null until they are known. */
function useAgents(signedIn: boolean): Agent[] | null {
  const [agents, setAgents] = useState<Agent[] | null>(null);
  useEffect(() => {
    if (!signedIn) return;
    let alive = true;
    const read = () =>
      void fetch("/api/agent", { cache: "no-store" })
        .then((r) => (r.ok ? (r.json() as Promise<{ agents?: Agent[] }>) : null))
        .then((j) => alive && Array.isArray(j?.agents) && setAgents(j.agents))
        .catch(() => {});
    read();
    // Read again when a CoTrader is added or changed (the Cadet card here, the chat), so the box follows without a reload.
    window.addEventListener(AGENT_PROFILE_EVENT, read);
    return () => {
      alive = false;
      window.removeEventListener(AGENT_PROFILE_EVENT, read);
    };
  }, [signedIn]);
  return agents;
}

/** How many open positions the Overview lists. The rest are on the Trades page. */
const SHOWN = 10;

/** Stands in for a figure that has not been read yet. */
const DASHES = "\u2013\u2013\u2013";

/** The steps to get going, shown until both are done: a CoTrader, then a wallet. The next one has the main button; the other is a quiet link. */
function GetStarted({ hasAgent, hasWallet }: { hasAgent: boolean; hasWallet: boolean }) {
  const t = useTranslations("overview");
  const steps = [
    { key: "agent", done: hasAgent, icon: Bot, title: t("stepAgentTitle"), text: t("stepAgentText"), href: "/agents?create=1", open: openCreateAgent, cta: t("createAgent") },
    { key: "wallet", done: hasWallet, icon: Wallet, title: t("stepWalletTitle"), text: t("stepWalletText"), href: "/wallets?add=1", open: undefined, cta: t("addWallet") },
  ];
  const next = steps.find((x) => !x.done);
  return (
    <Section title={t("getStarted")} icon={Radar}>
      <ol className="grid gap-px bg-border/60 md:grid-cols-2">
        {steps.map((st, n) => (
          <li key={st.key} className={cn("flex flex-col gap-3 bg-secondary p-4", st.done && "opacity-60")}>
            <div className="flex items-center gap-3">
              <span className={cn("grid size-8 shrink-0 place-items-center border text-sm font-bold", st.done ? "border-primary text-primary" : "border-border text-muted-foreground")}>{st.done ? <Check className="size-4" aria-hidden /> : n + 1}</span>
              <h3 className="text-sm font-bold">{st.title}</h3>
              {st.done && <span className="sr-only">(done)</span>}
            </div>
            <p className="text-xs leading-relaxed text-muted-foreground">{st.text}</p>
            {!st.done &&
              (() => {
                const look = st === next ? "cut-btn cut-btn-solid inline-flex h-11 w-fit items-center gap-2 px-5 text-sm font-bold" : "w-fit text-sm font-bold text-muted-foreground underline underline-offset-4 transition-colors hover:text-foreground";
                const words = (
                  <>
                    {st === next && <Plus className="size-4" aria-hidden />} {st.cta}
                  </>
                );
                // A CoTrader is made here, in a dialog; a wallet is added on its own screen.
                return st.open ? (
                  <button type="button" onClick={st.open} className={look}>
                    {words}
                  </button>
                ) : (
                  <Link href={st.href} className={look}>
                    {words}
                  </Link>
                );
              })()}
          </li>
        ))}
      </ol>
    </Section>
  );
}

/** The CoTraders, one row each, with a button to talk to it. */
/**
 * Shows the first `rows` items of the list inside it and scrolls for the rest: the height is measured from those rows, so it fits them exactly whatever they hold.
 * With that many or fewer, it is the list as it is.
 */
function ScrollAfter({ rows, children }: { rows: number; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  const [max, setMax] = useState<number | undefined>(undefined);
  useLayoutEffect(() => {
    const el = box.current;
    const list = el?.querySelector("ul");
    if (!el || !list) return;
    const measure = () => {
      const items = [...list.children] as HTMLElement[];
      if (items.length <= rows) return setMax(undefined);
      const last = items[rows - 1];
      setMax(last.offsetTop + last.offsetHeight);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(list);
    return () => ro.disconnect();
  }, [rows, children]);
  return (
    <div ref={box} className={cn("relative", max !== undefined && "overflow-y-auto overscroll-contain")} style={max !== undefined ? { maxHeight: max } : undefined}>
      {children}
    </div>
  );
}

function AgentRows({ agents }: { agents: Agent[] }) {
  const t = useTranslations("overview");
  const ta = useTranslations("agents");
  const opened = useOpenChats();
  return (
    <ul className="divide-y divide-border/60 px-4">
      {agents.map((a) => {
        const isOpen = opened.includes(a.id);
        const off = a.asleep || isOpen;
        return (
          <li key={a.id} className="flex items-center gap-3 py-3">
            <AgentLogo logo={a.logo} size={36} className={cn(a.asleep && "opacity-50 grayscale")} />
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <div className="flex min-w-0 items-center gap-2">
                <Link href={`/agents/${a.id}`} className="truncate text-sm font-bold underline-offset-4 hover:text-primary hover:underline">{a.name}</Link>
                {a.isDefault && <Pill tone="good">{t("default")}</Pill>}
                {a.asleep && <Pill>{t("asleep")}</Pill>}
              </div>
              <span className="truncate text-xs text-muted-foreground">{ta(`tone.${a.tone}`)}</span>
            </div>
            <TooltipProvider delayDuration={100}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <span className="inline-flex">
                    <button type="button" disabled={off} onClick={() => window.dispatchEvent(new CustomEvent(AGENT_EVENT, { detail: { id: a.id } }))} aria-label={t("chatWith", { name: a.name })} className="corners-diag corners-diag-edge grid size-9 place-items-center border border-transparent text-muted-foreground transition-colors hover:text-foreground disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:text-muted-foreground">
                      <MessagesSquare className="size-5" aria-hidden />
                    </button>
                  </span>
                </TooltipTrigger>
                <TooltipContent side="top">{a.asleep ? t("asleepTip", { name: a.name }) : isOpen ? t("chatOpenTip", { name: a.name }) : t("chatWith", { name: a.name })}</TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </li>
        );
      })}
    </ul>
  );
}

/** One card that shows the CoTraders or the latest alerts: the arrows in its heading switch between the two, and the CoTraders come first. */
function AgentsAndAlerts({ agents, alerts, now, className }: { agents: Agent[] | null; alerts: WatchData["alerts"]; now: number; className?: string }) {
  const t = useTranslations("overview");
  const [view, setView] = useState<"agents" | "alerts">("agents");
  const showingAgents = view === "agents";
  const flip = () => setView(showingAgents ? "alerts" : "agents");
  const arrow = "grid size-8 place-items-center border border-border text-muted-foreground transition-colors hover:border-primary/50 hover:text-foreground";
  return (
    <Section
      className={className}
      headerClassName="min-h-14"
      title={showingAgents ? t("yourAgents") : t("latestAlerts")}
      icon={showingAgents ? Bot : BellRing}
      action={
        <div className="flex items-center gap-3">
          <Link href={showingAgents ? "/agents" : "/alerts"} className="corners-diag inline-block text-sm font-bold text-primary underline-offset-4 hover:underline">
            {showingAgents ? t("manage") : t("seeAll")}
          </Link>
          <div className="flex items-center gap-1">
            <button type="button" onClick={flip} aria-label={showingAgents ? t("showAlerts") : t("showAgents")} className={arrow}>
              <ChevronLeft className="size-4" aria-hidden />
            </button>
            <button type="button" onClick={flip} aria-label={showingAgents ? t("showAlerts") : t("showAgents")} className={arrow}>
              <ChevronRight className="size-4" aria-hidden />
            </button>
          </div>
        </div>
      }
    >
      {showingAgents ? (
        agents === null ? (
          <div role="status" aria-label={t("loadingAgents")} className="flex flex-col gap-3 p-4">
            <div className="h-9 animate-pulse bg-border/40" />
            <div className="h-9 animate-pulse bg-border/40" />
          </div>
        ) : agents.length === 0 ? (
          <CadetBanner />
        ) : (
          <ScrollAfter rows={5}>
            <AgentRows agents={agents} />
          </ScrollAfter>
        )
      ) : (
        <ScrollAfter rows={3}>
          <AlertList flat alerts={alerts.slice(0, 20)} now={now} empty={t("alertsEmpty")} />
        </ScrollAfter>
      )}
    </Section>
  );
}

/** `total` once it is complete (and remembered in this browser under `key`); until then the remembered one, or null on a first visit: never a partial sum. */
function useKeptTotal(key: string, total: number, complete: boolean): number | null {
  useEffect(() => {
    if (!complete) return;
    try {
      localStorage.setItem(key, String(total));
    } catch {}
  }, [key, total, complete]);
  if (complete) return total;
  try {
    const kept = Number(localStorage.getItem(key) ?? NaN);
    return Number.isFinite(kept) ? kept : null;
  } catch {
    return null;
  }
}

/** What the Perps tile shows: the Hyperliquid account of the wallet perps are traded with, with its perps P&L over each window when Hyperliquid gave it. */
type PerpsSummary = { value: number; open: number; unrealized: number; pnl: PerpPnl | null } | "none" | "failed" | null;

type PerpsRead = Exclude<PerpsSummary, "none" | "failed" | null>;
/** The last perps summary read, kept in this browser so the Overview shows it at once next time while a fresh one is read. */
const PERPS_KEPT = "stryke:perps-summary";
function keptPerps(): { wallet: string; summary: PerpsRead } | null {
  try {
    const k = JSON.parse(localStorage.getItem(PERPS_KEPT) ?? "null") as { wallet?: unknown; summary?: PerpsRead } | null;
    return k && typeof k.wallet === "string" && k.summary && typeof k.summary.value === "number" ? { wallet: k.wallet, summary: k.summary } : null;
  } catch {
    return null;
  }
}

/**
 * The Hyperliquid account of the EVM wallet perps are traded with (the one chosen on the Perps screen): its value, open positions, their unrealized result and its perps P&L
 * over 24 hours, 7 days and 30 days. The last one read shows at once (it is kept in this browser) while a fresh one is read each time the Overview opens. "none" for a login
 * with no EVM wallet.
 */
/** The demo account's perps, in the Perps tile's shape. */
function useDemoPerpsSummary(demo: boolean): PerpsSummary {
  const { account, needsWallet } = usePaperPerps("jupiter", demo);
  const [now] = useState(() => Math.floor(Date.now() / 1000));
  if (!demo) return null;
  if (needsWallet) return "none";
  if (!account) return null;
  const value = account.balance + account.positions.reduce((s, p) => s + p.margin + (p.unrealizedPnl ?? 0), 0);
  return { value, open: account.positions.length, unrealized: account.positions.reduce((s, p) => s + (p.unrealizedPnl ?? 0), 0), pnl: demoWindows(account.history.map((h) => ({ at: h.closedAt, pnl: h.pnl })), account.positions.map((p) => ({ openedAt: p.openedAt, pnl: p.unrealizedPnl })), now) };
}

function usePerpsSummary(): PerpsSummary {
  const { evmWallets, replayChecked } = useSigningWallet();
  const [wallet] = usePerpsWallet(evmWallets);
  const [kept] = useState(() => (typeof window === "undefined" ? null : keptPerps()));
  const [read, setRead] = useState<{ wallet: string | null; summary: PerpsSummary } | null>(null);
  useEffect(() => {
    if (!replayChecked) return;
    let alive = true;
    if (!wallet) {
      const id = setTimeout(() => alive && setRead({ wallet: null, summary: "none" }), 0);
      return () => {
        alive = false;
        clearTimeout(id);
      };
    }
    void fetch(`/api/perps/live?wallet=${wallet}&pnl=1`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { account?: LiveAccountView; pnl?: PerpPnl | null } | null) => {
        if (!alive) return;
        const a = j?.account;
        const summary: PerpsSummary = a ? { value: a.accountValue, open: a.positions.length, unrealized: a.totalPnl, pnl: j?.pnl ?? null } : "failed";
        setRead({ wallet, summary });
        if (typeof summary === "object" && summary) {
          try {
            localStorage.setItem(PERPS_KEPT, JSON.stringify({ wallet, summary }));
          } catch {}
        }
      })
      .catch(() => alive && setRead({ wallet, summary: "failed" }));
    return () => {
      alive = false;
    };
  }, [wallet, replayChecked]);
  // A fresh read of this wallet wins. Until it comes, the kept one shows, as long as it is for the same wallet (or the wallet isn't known yet). A failed read keeps
  // showing the kept figures rather than blanking them.
  const fresh = read && read.wallet === (wallet ?? null) ? read.summary : null;
  const keptHere = kept && (!replayChecked || kept.wallet === wallet) ? kept.summary : null;
  if (fresh && fresh !== "failed") return fresh;
  return keptHere ?? fresh;
}

/** The open live prediction positions (Polymarket, through Jupiter) of the Solana wallet trades are made from: how many, and what they are up or down, in dollars. Null until read or when there are none. */
/** The open Jupiter perps of the Solana wallet trades are made from. Undefined until read; null when it can't be read; zero positions with no Solana wallet. */
function useJupiterPerpsSummary(demo: boolean): PerpsFigures | null | undefined {
  const { address } = useJupiterWallet();
  const { replayChecked } = useSigningWallet();
  const [read, setRead] = useState<{ wallet: string; summary: PerpsFigures | null } | null>(null);
  useEffect(() => {
    if (!address || demo) return;
    let alive = true;
    const load = () =>
      fetch(`/api/perps/jupiter/live?wallet=${address}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j: { positions?: Parameters<typeof jupiterFigures>[0] } | null) => {
          if (!alive) return;
          const summary = j?.positions ? jupiterFigures(j.positions, Math.floor(Date.now() / 1000)) : null;
          // A read that fails keeps what was last read.
          setRead((was) => (summary || was?.wallet !== address ? { wallet: address, summary } : was));
        })
        .catch(() => alive && setRead((was) => (was?.wallet === address ? was : { wallet: address, summary: null })));
    void load();
    const id = window.setInterval(() => document.visibilityState === "visible" && void load(), 60_000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [address, demo]);
  if (!address) return replayChecked ? jupiterFigures([], 0) : undefined;
  return read && read.wallet === address ? read.summary : undefined;
}

/** Hyperliquid's and Jupiter's perps as one. Null while either is still being read. */
function withJupiter(live: PerpsSummary, jupiter: PerpsFigures | null | undefined): PerpsSummary {
  if (live === null || jupiter === undefined) return null;
  if (!jupiter || jupiter.open === 0) return live;
  return typeof live === "object" ? addPerps(live, jupiter) : jupiter;
}

/** Undefined until it has been read; null when there are no positions (or no Solana wallet to read). */
function usePredictSummary(): { open: number; unrealized: number; value: number } | null | undefined {
  const { address } = useJupiterWallet();
  const { replayChecked } = useSigningWallet();
  const [read, setRead] = useState<{ wallet: string; summary: { open: number; unrealized: number; value: number } | null } | null>(null);
  useEffect(() => {
    if (!address) return;
    let alive = true;
    const load = () =>
      fetch(`/api/predict/live/positions?wallet=${address}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j: { positions?: PredictPosition[] } | null) => {
          if (!alive || !j?.positions) return;
          setRead({ wallet: address, summary: j.positions.length > 0 ? { open: j.positions.length, unrealized: j.positions.reduce((sum, p) => sum + p.pnl, 0), value: j.positions.reduce((sum, p) => sum + p.value, 0) } : null });
        })
        .catch(() => {});
    void load();
    const id = window.setInterval(() => document.visibilityState === "visible" && void load(), 60_000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, [address]);
  if (!address) return replayChecked ? null : undefined;
  return read && read.wallet === address ? read.summary : undefined;
}

/** Live perps at a glance: the account value, and its open positions with their unrealized result. A login with no EVM wallet is pointed at the Perps screen. */
function PerpsTile({ summary }: { summary: PerpsSummary }) {
  const figure = useFigure();
  const t = useTranslations("overview");
  const s = typeof summary === "object" && summary !== null ? summary : null;
  const signed = (n: number) => `${n > 0.005 ? "+" : ""}${figure(n, "USD").main}`;
  const hint =
    summary === "none" ? t("perpsNone") : summary === "failed" ? t("perpsFailed") : !s ? undefined : s.open > 0 ? t("perpsOpen", { count: s.open, pnl: signed(s.unrealized) }) : t("noOpenPositions");
  return <StatTile icon={PerpsLogo} label={t("perps")} href="/perps" loading={summary === null} value={s ? figure(s.value, "USD").main : DASHES} tone={s && s.open > 0 && Math.abs(s.unrealized) > 0.005 ? (s.unrealized > 0 ? "good" : "bad") : undefined} hint={hint} />;
}

/** The Overview, from data already in hand: the numbers that matter across every watched wallet, the open positions and the latest alerts. */
export function OverviewView({ data, now, agents = null, onSync }: { data: WatchData; now: number; /** The CoTraders the person has, once known. */ agents?: Agent[] | null; /** Runs a sync of the wallets and reads the result. Without it there is no sync button. */ onSync?: () => Promise<void> }) {
  const ago = useAgo();
  const t = useTranslations("overview");
  const fmt = useMoney();
  const figure = useFigure();
  const [pnlRange] = usePnlRange();
  const demo = useDemoMode() === true;
  const livePerps = usePerpsSummary();
  const demoPerps = useDemoPerpsSummary(demo);
  const jupiter = useJupiterPerpsSummary(demo);
  const perps = demo ? demoPerps : withJupiter(livePerps, jupiter);
  const livePredict = usePredictSummary();
  const practice = usePredict(now, undefined, demo);
  const predict = !demo ? livePredict ?? null : practice.holdings.length === 0 ? null : { open: practice.holdings.length, unrealized: practice.holdings.reduce((s, h) => s + h.worth - h.cost, 0), value: practice.holdings.reduce((s, h) => s + h.worth, 0) };
  const { settings, rates } = useSettings();
  const nativeUsd = useNativeUsd();
  const hasWallets = data.watches.length > 0;
  const [card, setCard] = useState<PnlCardData | null>(null);
  /** The token search opened from "Open a position". */
  const [opening, setOpening] = useState(false);
  const { signerFor } = useSigningWallet();
  /** The token being traded from a position's menu, with the side the dialog starts on. */
  const [trade, setTrade] = useState<(TradeToken & { side: "buy" | "sell" }) | null>(null);
  const everyPosition = data.watches.flatMap((w) => w.view.map((p) => ({ ...p, unit: w.unit, wallet: w.wallet, chain: (p as { chain?: ChainId }).chain ?? w.chain })));
  // Dead tokens (no recent price) are left out of the Overview; the Trades screen can show them.
  const live = everyPosition.filter((p) => p.value !== null);
  const positions = live.filter((p) => !isDust(p, nativeUsd));
  const briefs = useDemoBriefs(positions.slice(0, SHOWN).map((p) => ({ mint: p.mint, chain: p.chain })), 0);
  const deadHidden = everyPosition.length - live.length;
  const dustHidden = live.length - positions.length;
  /** How many tokens are left out (dead or dust), for the note under an empty list. */
  const hiddenTotal = deadHidden + dustHidden;
  const sameUnit = data.watches.every((w) => w.unit === data.watches[0].unit);
  // The totals are shown in the one unit they share, or in dollars when the wallets count in different coins (there is no adding SOL to ETH).
  const unit: Unit = hasWallets && sameUnit ? data.watches[0].unit : "USD";
  const toUnit = (amount: number, from: Unit): number | null => (unit === from ? amount : usdWorth(amount, from, rates));
  const lastChecked = data.watches.reduce<number | null>((m, w) => (w.checkedAt === null ? m : Math.max(m ?? 0, w.checkedAt)), null);
  const alertsToday = data.alerts.filter((a) => now - a.at < 86_400).length;
  // A wallet counts toward the totals only when its coin can be turned into the shared unit. The rates arrive a moment after the page does (and a coin's price can be missing),
  // so a wallet that cannot be counted yet is left out and said so, never added as zero and never allowed to blank the whole total.
  const ratesLoading = rates === null;
  const counted = data.watches.filter((w) => unit === w.unit || usdWorth(1, w.unit, rates) !== null);
  const left = data.watches.filter((w) => !counted.includes(w));
  const leftCoins = [...new Set(left.map((w) => w.unit))].join(" and ");
  const leftNote = left.length === 0 ? null : ratesLoading ? t("readingPrices") : t("notCounted", { coins: leftCoins, count: left.length });
  const balances = counted
    .map((w) => {
      const v = walletValue(w.nativeBalance, w.stableBalance, nativeUsd(w.unit));
      return v === null ? null : toUnit(v, w.unit);
    })
    .filter((b): b is number => b !== null);
  const balance = balances.reduce((a, b) => a + b, 0);
  // A wallet's P&L that is not a number is counted as nothing, not as a reason to show no total.
  const pnl = counted.reduce((sum, w) => {
    const v = toUnit(Number.isFinite(w.pnl[pnlRange]) ? w.pnl[pnlRange] : 0, w.unit);
    return sum + (v ?? 0);
  }, 0);
  // Perps P&L (in dollars, from Hyperliquid) is added to the spot P&L over the same window; the hint shows the two apart once perps have moved.
  const perpsPnlUsd = typeof perps === "object" && perps?.pnl ? perps.pnl[pnlRange] : 0;
  const perpsPnl = perpsPnlUsd === 0 ? 0 : toUnit(perpsPnlUsd, "USD");
  const pnlAvailable = counted.length > 0;
  const [pnlView] = usePnlView();
  const pnlLabel = usePnlLabel();
  const open = pnlView === "unrealized";
  // What the open tokens are worth over what they cost, in the shared unit, and the open perps positions' result (in dollars).
  const unrealizedSpot = positions.filter((p) => !p.free && counted.some((w) => w.unit === p.unit)).reduce((sum, p) => sum + (toUnit((p.value ?? 0) - p.cost, p.unit) ?? 0), 0);
  const unrealizedPerps = typeof perps === "object" && perps ? (toUnit(perps.unrealized, "USD") ?? 0) : 0;
  // Open prediction positions count in the unrealized view (what they are up or down now); their settled results are not read by window yet.
  const unrealizedPredict = predict ? (toUnit(predict.unrealized, "USD") ?? 0) : 0;
  const total = open ? unrealizedSpot + unrealizedPerps + unrealizedPredict : pnl + (perpsPnl ?? 0);
  const pnlFigure = figure(total, unit);
  /** When the wallets were last read, for the Portfolio tile. */
  const syncedNote = lastChecked === null ? t("readingWallets") : t("synced", { when: ago(lastChecked, now) });
  const sign = (n: number, u: Unit) => `${n > 0 ? "+" : ""}${figure(n, u).main}`;
  const pnlSplitBase = open ? (typeof perps === "object" && perps && perps.unrealized !== 0 ? t("split", { spot: sign(unrealizedSpot, unit), perps: sign(perps.unrealized, "USD") }) : null) : perpsPnlUsd !== 0 ? t("split", { spot: sign(pnl, unit), perps: sign(perpsPnlUsd, "USD") }) : null;
  const pnlSplit = open && predict && predict.unrealized !== 0 ? [pnlSplitBase ?? t("splitSpot", { spot: sign(unrealizedSpot, unit) }), t("splitPredict", { amount: sign(predict.unrealized, "USD") })].join(" · ") : pnlSplitBase;
  const coins = positions.filter((p) => counted.some((w) => w.unit === p.unit)).reduce((sum, p) => sum + (toUnit(p.value ?? 0, p.unit) ?? 0), 0);
  // What open prediction positions are worth now counts too, so a buy moves money from the wallet's USDC into a position instead of making it disappear.
  const predictValue = predict ? (toUnit(predict.value, "USD") ?? 0) : 0;
  // Portfolio is everything held: the watched wallets, open predictions and what is in the perps account.
  const perpsValue = typeof perps === "object" && perps ? (toUnit(perps.value, "USD") ?? 0) : 0;
  // The total is three reads that land at different times. Until all are in, the last complete one shows, so the figure never counts up in front of you.
  const settled = lastChecked !== null && !ratesLoading && perps !== null && (demo ? practice.ready : livePredict !== undefined);
  const total3 = useKeptTotal(`stryke:net:${demo ? "demo" : "live"}:${unit}:${data.watches.map((w) => w.wallet).join(",")}`, balance + coins + predictValue + perpsValue, settled && perps !== "failed" && (demo || jupiter !== null));
  const sum = total3 ?? (settled ? balance + coins + predictValue + perpsValue : null);
  const portfolioFigure = figure(sum ?? 0, unit);
  const stable = data.watches.reduce((sum, w) => sum + (w.stableBalance ?? 0), 0);
  // Under half a dollar of USDC there is nothing to trade with: the Portfolio tile offers a deposit in place of its small print. Demo's cash is not in these wallets.
  const lowCash = !demo && hasWallets && settled && stable < 0.5;
  const portfolioSub = (perpsValue === 0 && sameUnit && unit !== "USD" && settings.second === NATIVE && !settings.hideBalances ? nativeAndStable(balance + coins, stable, nativeUsd(unit), unit) : null) ?? portfolioFigure.sub;

  // The same positions the list below shows: dead tokens and dust are left out here too.
  const near = nearRules(data.watches.map((w) => ({ ...w, view: w.view.filter((p) => p.value !== null && !isDust({ value: p.value, unit: w.unit }, nativeUsd)) })));
  const hasRules = data.watches.some((w) => hasMeasurableRules(w.rules));

  const ADD = t("addToSee");
  // What Demo holds, and its rules, are on the Trades tab.
  const walletsHref = demo ? "/wallets?tab=trades" : "/wallets";
  // A coin held in Demo opens its Demo page, never the live one.
  const coinHref = (mint: string) => {
    const chain = positions.find((p) => p.mint === mint)?.chain;
    return demo ? paperTokenHref(mint, undefined, chain) : tokenHref(mint, chain);
  };
  return (
    <div className="flex flex-col gap-6">
      {agents !== null && (!hasWallets || agents.length === 0) && <GetStarted hasAgent={agents.length > 0} hasWallet={hasWallets} />}

      <dl className="grid auto-rows-fr grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={Wallet} label={t("portfolio")} href={walletsHref} action={lowCash ? undefined : <DashboardFunds demo={demo} />} controls={lowCash ? <DashboardFunds demo={demo} big /> : undefined} controlsBelow={lowCash} loading={hasWallets && !settled} value={!hasWallets || sum === null ? DASHES : balances.length === 0 ? (lastChecked === null || (counted.length === 0 && ratesLoading) ? DASHES : counted.length === 0 ? t("noPrice") : t("notRead")) : portfolioFigure.main} hint={lowCash ? undefined : !hasWallets ? ADD : [leftNote, portfolioSub, coins > 0 ? t("inTokens", { amount: fmt(coins, unit) }) : t("watched", { count: data.watches.filter((w) => !data.free?.includes(w.wallet)).length, max: data.max }), predictValue > 0 ? t("inPredictions", { amount: fmt(predictValue, unit) }) : null, perpsValue > 0 ? t("inPerps", { amount: fmt(perpsValue, unit) }) : null, syncedNote].filter(Boolean).join(" · ")} />
        <PerpsTile summary={perps} />
        <StatTile icon={Target} label={pnlLabel(pnlView)} action={hasWallets ? <PnlSwitch /> : undefined} controls={hasWallets && !open ? <PnlToggle /> : undefined} controlsBelow corner={onSync && hasWallets ? <SyncButton onSync={onSync} /> : undefined} loading={hasWallets && !settled} value={!hasWallets || !settled ? DASHES : pnlAvailable ? pnlFigure.main : t("noPrice")} tone={!hasWallets || !pnlAvailable || total === 0 ? undefined : total > 0 ? "good" : "bad"} hint={!hasWallets ? ADD : [leftNote, pnlSplit].filter(Boolean).join(" · ")} />
        <SplitStatTile top={{ icon: Bot, label: t("agents"), value: agents === null ? DASHES : agents.length, href: "/agents" }} bottom={{ icon: BellRing, label: t("alerts24h"), value: alertsToday, href: "/alerts" }} />
      </dl>

      {/* Trending tokens as one bar across the page; its heading turns into a search. */}
      <div className="order-4 lg:order-none">
        <TrendingSection />
      </div>

      {/* Open positions and the CoTraders are one box on a wide screen, side by side with a line between. On a phone they are separate boxes in the page's own order: the CoTraders, then open positions, then trending tokens. */}
      <div className="contents lg:grid lg:grid-cols-[1.2fr_1fr] lg:gap-0 lg:border lg:border-border lg:bg-secondary">
        <Section className="order-3 lg:order-none lg:border-0" headerClassName="min-h-14" title={t("openPositions")} icon={Layers} action={<Link href="/wallets?tab=trades" className="corners-diag inline-block text-sm font-bold text-primary underline-offset-4 hover:underline">{t("manage")}</Link>}>
          <AnimatedHeight center={!hasWallets || positions.length === 0}>
          {!hasWallets ? (
            <EmptyState icon={CyclingIcon} title={t("noWallet")} action={<Link href="/wallets?add=1" className="corners-diag inline-block text-sm font-bold text-primary underline underline-offset-4">{t("addWallet")}</Link>}>
              {t("noWalletText")}
            </EmptyState>
          ) : positions.length === 0 ? (
            <EmptyState
              icon={Radar}
              title={hiddenTotal > 0 ? t("nothingWorth") : t("waiting")}
              action={
                <button type="button" onClick={() => setOpening(true)} className="text-sm font-bold text-primary underline underline-offset-4 whitespace-nowrap">
                  {t("openPosition")}
                </button>
              }
            >
              {hiddenTotal > 0 ? (
                // The link stays on the line with the word before it, never alone.
                t.rich("hidden", {
                  count: hiddenTotal,
                  keep: (c) => <span className="whitespace-nowrap">{c}</span>,
                  link: (c) => (
                    <Link href="/wallets?tab=trades&show=hidden" className="font-bold text-foreground underline underline-offset-4 hover:text-primary">
                      {c}
                    </Link>
                  ),
                })
              ) : (
                t("buysShow")
              )}
            </EmptyState>
          ) : (
            <div className="px-4">
              <PositionRows
                briefs={briefs}
                positions={positions.slice(0, SHOWN)}
                now={now}
                hrefFor={coinHref}
                actions={(p) => {
                  const card = positionCard(p, briefs[p.mint], { paper: false, hide: settings.hideBalances });
                  const whyNot = !demo && p.chain !== "solana" ? t("solanaOnly") : !signerFor(p.wallet) ? t("connectToTrade") : null;
                  return (
                    <PositionMenu
                      name={briefs[p.mint]?.symbol || p.mint.slice(0, 4)}
                      href={coinHref(p.mint)}
                      onShare={card ? () => setCard(card) : null}
                      whyNot={whyNot}
                      onTrade={(side) => setTrade({ chain: p.chain, mint: p.mint, wallet: p.wallet, symbol: briefs[p.mint]?.symbol ?? "", name: briefs[p.mint]?.name ?? "", side })}
                    />
                  );
                }}
              />
              {positions.length > SHOWN && (
                <p className="border-t border-border/60 py-3.5 text-sm text-muted-foreground">
                  {t.rich("showing", {
                    shown: SHOWN,
                    total: positions.length,
                    link: (c) => (
                      <Link href="/wallets?tab=trades" className="whitespace-nowrap font-bold text-foreground underline underline-offset-4 hover:text-primary">
                        {c}
                      </Link>
                    ),
                  })}
                </p>
              )}
            </div>
          )}
          </AnimatedHeight>
        </Section>

        <div className="contents lg:flex lg:flex-col lg:border-l lg:border-border">
          <AgentsAndAlerts className="order-2 lg:order-none lg:border-0" agents={agents} alerts={data.alerts} now={now} />
          {hasWallets && <NearRulesSection className="order-5 lg:order-none lg:border-0 lg:border-t" items={near} hasRules={hasRules} hrefFor={coinHref} rulesHref={walletsHref} />}
        </div>
      </div>

      <PnlCardDialog card={card} onClose={() => setCard(null)} />
      <PaperSearchDialog open={opening} onClose={() => setOpening(false)} live={!demo} />
      {/* After a swap the wallets are synced again once the provider has it, so the positions follow. */}
      {trade && <TradeDialog key={`${trade.wallet}-${trade.mint}-${trade.side}`} open onClose={() => setTrade(null)} onDone={() => onSync && setTimeout(() => void onSync(), 8_000)} token={trade} startSide={trade.side} solUsd={nativeUsd("SOL")} />}
    </div>
  );
}

export function OverviewPanel() {
  const t = useTranslations("overview");
  const me = useMe();
  const demo = useDemoMode() === true;
  const { data, now, failed, reload } = useWatchData(me !== undefined && me !== null);
  const agents = useAgents(me !== undefined && me !== null);

  /** The same sync the Wallets screen runs: check every watched wallet now (this also tells the server the time zone, for "today"), then read what it stored. */
  async function sync() {
    try {
      const res = await fetch("/api/watch/check", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ utcOffsetMinutes: -new Date().getTimezoneOffset() }), signal: AbortSignal.timeout(45_000) });
      if (!res.ok) {
        const j = (await res.json().catch(() => null)) as { error?: unknown } | null;
        pushToast({ id: `sync-failed:${Date.now()}`, title: t("syncFailed"), body: typeof j?.error === "string" ? j.error : t("tryAgain"), tone: "bad", kind: "info", silent: true });
      }
    } catch (e) {
      // Slow is not broken: the server carries on, and what it has stored so far is read below.
      if (!(e instanceof DOMException && e.name === "TimeoutError")) pushToast({ id: `sync-failed:${Date.now()}`, title: t("noServer"), body: t("checkConnection"), tone: "bad", kind: "info", silent: true });
    }
    await reload();
  }

  if (me === undefined) return <OverviewSkeleton />;
  if (me === null) return <SignInGate text={t("gate")} />;
  if (!data) {
    return failed ? (
      <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3.5 py-3 text-sm font-bold">{t("loadFailed")}</p>
    ) : (
      <OverviewSkeleton />
    );
  }
  return <OverviewView data={data} now={now} agents={agents} onSync={demo ? undefined : sync} />;
}

"use client";

import { ArrowLeftRight, Crosshair, Flame, LineChart as LineChartIcon, Search, Trophy, X } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { EmptyState, GainPill, Pill, Section } from "@/components/kit/kit";
import { WalletAvatar } from "@/components/kit/WalletAvatar";
import { DOWN, LineChart, UP } from "@/components/LineChart";
import { useMoney } from "@/components/SettingsProvider";
import { ChainFilter, type ChainChoice } from "@/components/kit/ChainFilter";
import { ChainIcon } from "@/components/kit/ChainIcon";
import { ScrambleText } from "@/components/kit/ScrambleText";
import { LIVE_CHAINS, type Chain, type ChainId } from "@/lib/chain/chains.ts";
import { motionReduced } from "@/lib/settings.ts";
import { RowsSkeleton } from "@/components/skeletons";
import { TokenLogo } from "@/components/TokenLogo";
import { Skeleton } from "@/components/ui/skeleton";
import { useTokenBriefs } from "@/components/useTokenBriefs";
import { ago } from "@/lib/ago.ts";
import type { Unit } from "@/lib/cotrader/rules.ts";
import { shortMint } from "@/lib/format.ts";
import { fmtChange, fmtCompactUsd, fmtPrice } from "@/lib/tokens/format.ts";
import { isEvm, isMint, type TokenHit } from "@/lib/tokens/search.ts";
import type { TrendingToken } from "@/lib/tokens/trending.ts";
import type { ClosedTrade, HistoryRow } from "@/lib/watch/history.ts";
import { holdLabel, type NearRule, type Point, type TradeRecord } from "@/lib/watch/overview.ts";
import type { PnlRange } from "@/lib/watch/pnl.ts";
import type { PublicWatch } from "@/lib/watch/public.ts";
import { SYNCED_EVENT } from "@/lib/watch/stale.ts";
import { enrich, type ClosedRow, type TradeRow } from "@/lib/watch/tradesView.ts";
import { cn } from "@/lib/utils";

/** "See all" and the like in a section's heading. */
const HEAD_LINK = "text-sm font-bold text-primary underline-offset-4 hover:underline";

type TradesWallet = PublicWatch & { history: HistoryRow[]; closed: ClosedTrade[] };

/** Every watched wallet's trades and finished trades, newest first. Null until read; "failed" when the first read failed. */
export type TradesFeed = { history: TradeRow[]; closed: ClosedRow[] } | null | "failed";

/** Reads the trades once, again after each sync, and whenever `reload` is called. A failed read after a good one keeps what was read. */
export function useTradesFeed(enabled: boolean): [TradesFeed, () => Promise<void>] {
  const [feed, setFeed] = useState<TradesFeed>(null);
  const load = useCallback(async () => {
    try {
      const res = await fetch("/api/trades", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const { history, closed } = enrich(((await res.json()) as { wallets: TradesWallet[] }).wallets);
      setFeed({ history, closed });
    } catch {
      setFeed((cur) => (cur && cur !== "failed" ? cur : "failed"));
    }
  }, []);
  useEffect(() => {
    if (!enabled) return;
    const first = setTimeout(() => void load(), 0);
    const synced = () => void load();
    window.addEventListener(SYNCED_EVENT, synced);
    return () => {
      clearTimeout(first);
      window.removeEventListener(SYNCED_EVENT, synced);
    };
  }, [enabled, load]);
  return [feed, load];
}

const RANGE_TITLE: Record<PnlRange, string> = { "24h": "24-hour P&L", "7d": "7-day P&L", "30d": "30-day P&L" };
const RANGE_WORDS: Record<PnlRange, string> = { "24h": "the last 24 hours", "7d": "the last 7 days", "30d": "the last 30 days" };

/** The P&L over the window chosen on the P&L tile, as a line: it steps at each sell and ends at the tile's figure. The tile's switch is the only one; the title says the window. */
function PnlChart({ points, unit, range, loading }: { points: Point[]; unit: Unit; range: PnlRange; loading: boolean }) {
  const fmt = useMoney();
  const total = points[points.length - 1]?.y ?? 0;
  const empty = points.length <= 2 && total === 0;
  // One height whatever it shows (loading, empty or the line), so the card does not change height when the window is switched.
  return (
    <div className="flex h-[279px] flex-col">
      {loading ? (
        <div className="p-4">
          <Skeleton className="h-[240px] w-full" />
        </div>
      ) : empty ? (
        <EmptyState icon={LineChartIcon} title="No trades in this window">
          What your sells made in {RANGE_WORDS[range]}, and the gain on positions opened in it.
        </EmptyState>
      ) : (
        <div className="px-2 pb-2 pt-3">
          <LineChart series={[{ key: "pnl", label: "P&L", points, area: true, color: total >= 0 ? UP : DOWN }]} yFormat={(n) => fmt(n, unit)} zeroBaseline={false} withClock={range !== "30d"} height={240} compact ariaLabel={`P&L over ${RANGE_WORDS[range]}`} />
        </div>
      )}
    </div>
  );
}

/**
 * One card for how the window went: the P&L line on the left with the win rate under it, and the latest trades that made it on the right (under it on a phone). The window is the one chosen on
 * the P&L tile, and the title says it.
 */
export function PnlAndTradesSection({ points, unit, range, loading, rows, now, several, record }: { points: Point[]; unit: Unit; range: PnlRange; loading: boolean; rows: TradeRow[] | null | "failed"; now: number; /** More than one wallet is watched, so each trade says which. */ several: boolean; /** How the trades finished in the window went: null while read. */ record: TradeRecord | null }) {
  return (
    <Section title={RANGE_TITLE[range]} icon={LineChartIcon} action={<Link href="/trades" className={HEAD_LINK}>See all trades</Link>}>
      <div className="grid flex-1 lg:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
        <div className="flex flex-col">
          <PnlChart points={points} unit={unit} range={range} loading={loading} />
          <RecordStrip record={record} unit={unit} range={range} />
        </div>
        <div className="flex flex-col border-t border-border lg:border-l lg:border-t-0">
          <h3 className="flex items-center gap-2 px-4 pt-3 text-xs font-bold text-muted-foreground">
            <ArrowLeftRight className="size-3.5" aria-hidden /> Recent trades
          </h3>
          <RecentTrades rows={rows} now={now} several={several} />
        </div>
      </div>
    </Section>
  );
}

const pctText = (n: number) => `${n >= 0 ? "+" : "-"}${Math.abs(n).toFixed(0)}%`;

/** The rules something has started moving toward, closest first, each with a bar of how far along it is. */
export function NearRulesSection({ items, hasRules, className }: { items: NearRule[]; hasRules: boolean; className?: string }) {
  const fmt = useMoney();
  const shown = items.slice(0, 5);
  const briefs = useTokenBriefs(shown.flatMap((r) => (r.mint ? [r.mint] : [])));
  return (
    <Section className={className} headerClassName="min-h-14" title="Monitoring" icon={Crosshair} action={<Link href="/wallets" className={HEAD_LINK}>Rules</Link>}>
      {!hasRules ? (
        <EmptyState icon={Crosshair} title="No rules yet" action={<Link href="/wallets" className="text-sm font-bold text-primary underline underline-offset-4">Set rules</Link>}>
          Give a wallet a stop, a trim or a daily target, and how close each one is shows here.
        </EmptyState>
      ) : shown.length === 0 ? (
        <EmptyState icon={Crosshair} title="Nothing near a rule">
          Nothing has started moving toward a stop, a trim or a daily limit yet.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-border/60 px-4">
          {shown.map((r) => {
            const brief = r.mint ? briefs[r.mint] : undefined;
            const name = r.mint ? brief?.symbol || shortMint(r.mint) : r.walletName;
            const isPct = r.kind === "stop" || r.kind === "trim";
            const bad = r.kind === "stop" || r.kind === "daily-loss";
            const what = r.kind === "stop" ? `Stop at ${pctText(r.target)}` : r.kind === "trim" ? `Trim at ${pctText(r.target)}` : r.kind === "daily-target" ? `Today's target, ${fmt(r.target, r.unit)}` : `Daily loss limit, ${fmt(-r.target, r.unit)}`;
            const left = isPct ? `${Math.abs(r.target - r.at).toFixed(0)} points to go` : `${fmt(Math.abs(r.target - r.at), r.unit)} to go`;
            return (
              <li key={r.key} className="flex flex-col gap-2 py-3">
                <div className="flex items-center gap-3">
                  {r.mint ? <TokenLogo logo={brief?.logo ?? null} alt={brief?.altLogos} mint={r.mint} size={28} /> : <WalletAvatar address={r.wallet} size={28} />}
                  <div className="flex min-w-0 flex-1 flex-col">
                    {r.mint ? (
                      <Link href={`/token/${r.mint}`} className="w-fit truncate text-sm font-bold underline-offset-4 hover:text-primary hover:underline">{name}</Link>
                    ) : (
                      <span className="truncate text-sm font-bold">{name}</span>
                    )}
                    <span className="truncate text-xs text-muted-foreground">{what}</span>
                  </div>
                  <span className={cn("text-sm font-bold tabular-nums", r.at >= 0 ? "text-primary" : "text-destructive")}>{isPct ? pctText(r.at) : fmt(r.at, r.unit)}</span>
                </div>
                <div className="flex items-center gap-3">
                  <div className="h-1.5 flex-1 bg-border/60" role="progressbar" aria-label={`${name}: ${what}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(r.progress, 1) * 100)}>
                    <div className={cn("h-full", bad ? "bg-destructive" : "bg-primary")} style={{ width: `${Math.min(r.progress, 1) * 100}%` }} />
                  </div>
                  <span className="w-32 shrink-0 text-right text-xs text-muted-foreground">{r.progress >= 1 ? "Reached" : left}</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Section>
  );
}

const KIND_WORD: Record<HistoryRow["kind"], string> = { buy: "Bought", sell: "Sold", received: "Received" };

/** The latest buys, sells and tokens received across the watched wallets, with what each sell made. */
function RecentTrades({ rows, now, several }: { rows: TradeRow[] | null | "failed"; now: number; several: boolean }) {
  const fmt = useMoney();
  const shown = Array.isArray(rows) ? rows.slice(0, 6) : [];
  const briefs = useTokenBriefs(shown.map((r) => r.mint));
  return (
    <>
      {rows === null ? (
        <RowsSkeleton rows={4} className="px-4" />
      ) : rows === "failed" ? (
        <p className="px-4 py-6 text-sm text-muted-foreground">Couldn&apos;t read your trades. They&apos;re on the <Link href="/trades" className="font-bold text-foreground underline underline-offset-4">Trades page</Link>.</p>
      ) : shown.length === 0 ? (
        <EmptyState icon={ArrowLeftRight} title="No trades yet">
          Buys and sells by your watched wallets show here.
        </EmptyState>
      ) : (
        <ul className="divide-y divide-border/60 px-4">
          {shown.map((r) => {
            const brief = briefs[r.mint];
            return (
              <li key={`${r.wallet}:${r.signature}:${r.mint}:${r.kind}`} className="grid grid-cols-[auto_1fr_auto] items-center gap-x-3 py-3">
                <TokenLogo logo={brief?.logo ?? null} alt={brief?.altLogos} mint={r.mint} size={32} />
                <div className="flex min-w-0 flex-col gap-0.5">
                  <Link href={`/token/${r.mint}`} title={r.mint} className="w-fit truncate text-sm font-bold underline-offset-4 hover:text-primary hover:underline">{brief?.symbol || shortMint(r.mint)}</Link>
                  <span className="truncate text-xs text-muted-foreground">
                    {KIND_WORD[r.kind]} &middot; {ago(r.time, now)}
                    {several && <> &middot; {r.walletName}</>}
                  </span>
                </div>
                <div className="flex flex-col items-end gap-1">
                  {r.kind === "received" ? <Pill>Free</Pill> : <span className="text-sm font-bold tabular-nums">{fmt(r.amount, r.unit)}</span>}
                  {r.kind === "sell" && r.result !== undefined && <Pill tone={r.result >= 0 ? "good" : "bad"}>{`${r.result >= 0 ? "+" : "-"}${fmt(Math.abs(r.result), r.unit)}`}</Pill>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

/** A day of a token's price as a small line, mint when it is up and red when it is down. */
function Spark({ points, up }: { points: number[]; up: boolean }) {
  if (points.length < 2) return <span className="w-12" aria-hidden />;
  const lo = Math.min(...points);
  const span = Math.max(...points) - lo || 1;
  const d = points.map((v, i) => `${i === 0 ? "M" : "L"}${((i / (points.length - 1)) * 64).toFixed(1)},${(22 - ((v - lo) / span) * 20).toFixed(1)}`).join(" ");
  return (
    <svg viewBox="0 0 64 24" preserveAspectRatio="none" className={cn("h-6 w-12 shrink-0", up ? "text-primary" : "text-destructive")} aria-hidden>
      <path d={d} fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

/** The chains with a trending list, in the order the bar goes through them. */
const TREND_CHAINS: Chain[] = LIVE_CHAINS.filter((c) => c.gecko !== null);

/** How long each chain stays up before the bar moves to the next one, in milliseconds. Kept in step with the .trend-timer animation in globals.css. */
export const TREND_MS = 14_000;

type ChainTrend = { tokens: TrendingToken[]; volume: { usd24h: number; change: number | null } | null };

/** Each chain's list is kept in this browser and not asked for again for three minutes, so coming back to the Overview (or the bar coming round again) shows it at once. */
const TREND_KEEP_MS = 180_000;
const TREND_STORE = "stryke-trending";
type KeptTrends = Partial<Record<ChainId, ChainTrend & { at: number }>>;
function readKept(): KeptTrends {
  try {
    return (JSON.parse(localStorage.getItem(TREND_STORE) ?? "{}") as KeptTrends) ?? {};
  } catch {
    return {};
  }
}
function keep(chain: ChainId, trend: ChainTrend): void {
  try {
    localStorage.setItem(TREND_STORE, JSON.stringify({ ...readKept(), [chain]: { ...trend, at: Date.now() } }));
  } catch {
    /* storage full or off: it is read again next time */
  }
}

/**
 * What is trending on each supported chain, one chain at a time: the heading's chain name scrambles into the next one, the chain's coin price and its DEX volume over the
 * last day sit on the right, and the twelve tokens rise in one after another. The row of chains under the heading shows which one is up, and the bar moves on every
 * TREND_MS. Pointing at the bar (or focusing in it) holds it; any chain can be picked. With reduced motion it does not move on by itself and nothing
 * animates; the chains can still be picked. The next chain is read ahead, so it is ready when its turn comes.
 */
export function TrendingSection() {
  const [at, setAt] = useState(0);
  // Searching: the heading is a search box and the tokens under it are what it found.
  const [searching, setSearching] = useState(false);
  const [text, setText] = useState("");
  const [filter, setFilter] = useState<ChainChoice>("all");
  const [found, setFound] = useState<{ q: string; chain: ChainChoice; hits: TokenHit[] } | null>(null);
  const q = text.trim();
  useEffect(() => {
    if (!searching || q.length < 2) return;
    let alive = true;
    const id = setTimeout(async () => {
      try {
        const res = await fetch(`/api/tokens/search?q=${encodeURIComponent(q)}&chain=${filter}`);
        const j = (await res.json().catch(() => null)) as { hits?: TokenHit[] } | null;
        if (alive) setFound({ q, chain: filter, hits: res.ok ? (j?.hits ?? []).slice(0, 12) : [] });
      } catch {
        if (alive) setFound({ q, chain: filter, hits: [] });
      }
    }, 280);
    return () => {
      alive = false;
      clearTimeout(id);
    };
  }, [searching, q, filter]);
  const results = found && found.q === q && found.chain === filter ? found.hits : null;
  // The trending tokens stay up until something has been typed to search for.
  const showResults = searching && q.length >= 2;
  const field = useRef<HTMLInputElement>(null);
  const startSearching = () => {
    setSearching(true);
    field.current?.focus();
  };
  const stopSearching = () => {
    setSearching(false);
    setText("");
  };
  const [trends, setTrends] = useState<Partial<Record<ChainId, ChainTrend | "failed">>>({});
  const asked = useRef(new Set<ChainId>());
  // Reduced motion is known only in the browser: until then the bar holds still, as it will for anyone who asked for less motion.
  const [moving, setMoving] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setMoving(!motionReduced()), 0);
    return () => clearTimeout(id);
  }, []);

  // The lists this browser kept, shown at once (read after the first paint, as storage is only in the browser).
  useEffect(() => {
    const id = setTimeout(() => {
      const kept = readKept();
      setTrends((t) => {
        const out = { ...t };
        for (const c of TREND_CHAINS) {
          const k = kept[c.id];
          if (k && !(out[c.id] && out[c.id] !== "failed")) out[c.id] = { tokens: k.tokens, volume: k.volume };
        }
        return out;
      });
    }, 0);
    return () => clearTimeout(id);
  }, []);

  const chain = TREND_CHAINS[at];
  const next = TREND_CHAINS[(at + 1) % TREND_CHAINS.length];
  useEffect(() => {
    const kept = readKept();
    for (const c of [chain, next]) {
      if (asked.current.has(c.id)) continue;
      // What this browser kept is shown (see below); it is asked for again only once it is old.
      const k = kept[c.id];
      if (k && Date.now() - k.at < TREND_KEEP_MS) continue;
      asked.current.add(c.id);
      fetch(`/api/tokens/trending?chain=${c.id}`)
        .then((r) => (r.ok ? (r.json() as Promise<ChainTrend>) : Promise.reject(new Error(String(r.status)))))
        .then((j) => {
          const trend = { tokens: j.tokens, volume: j.volume };
          keep(c.id, trend);
          setTrends((t) => ({ ...t, [c.id]: trend }));
          // Asked again once it is old, the next time the chain comes up.
          setTimeout(() => asked.current.delete(c.id), TREND_KEEP_MS);
        })
        .catch(() => {
          // Asked again the next time the chain comes up. A list already showing stays.
          asked.current.delete(c.id);
          setTrends((t) => (t[c.id] && t[c.id] !== "failed" ? t : { ...t, [c.id]: "failed" }));
        });
    }
  }, [chain, next]);

  const trend = trends[chain.id];
  const list = trend && trend !== "failed" ? trend.tokens.slice(0, 12) : [];
  const briefs = useTokenBriefs(chain.id === "solana" ? list.map((t) => t.mint) : []);
  const go = (i: number) => setAt(((i % TREND_CHAINS.length) + TREND_CHAINS.length) % TREND_CHAINS.length);
  // Moves on to the next chain every TREND_MS, unless the pointer is on the bar or focus is in it. Picking a chain starts the wait again.
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!moving || held || searching) return;
    const id = setTimeout(() => setAt((a) => (a + 1) % TREND_CHAINS.length), TREND_MS);
    return () => clearTimeout(id);
  }, [moving, held, searching, at]);

  // The underline under the chains is one bar that slides to the chain showing: placed straight on the element, measured from that chain's tab (and again when the row
  // changes size). The first placing does not slide.
  const tabRow = useRef<HTMLDivElement>(null);
  const underline = useRef<HTMLSpanElement>(null);
  const placed = useRef(false);
  useLayoutEffect(() => {
    const row = tabRow.current;
    const bar = underline.current;
    if (!row || !bar) return;
    const place = () => {
      const tab = row.querySelectorAll<HTMLElement>('[role="tab"]')[at];
      if (!tab) return;
      if (!placed.current) bar.style.transitionDuration = "0s";
      bar.style.transform = `translateX(${tab.offsetLeft}px)`;
      bar.style.width = `${tab.offsetWidth}px`;
      if (!placed.current) {
        placed.current = true;
        requestAnimationFrame(() => (bar.style.transitionDuration = ""));
      }
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(row);
    return () => ro.disconnect();
  }, [at]);

  return (
    <section
      aria-label="Trending tokens"
      className="trending flex flex-col border border-border bg-secondary"
      onPointerEnter={() => setHeld(true)}
      onPointerLeave={() => setHeld(false)}
      onFocus={() => setHeld(true)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setHeld(false);
      }}
    >
      {/* The heading and the search box share one row. Opening the search folds the title away and the small box on the right widens across the row, its words giving way to the
          field and the chain filter coming in; closing runs it back. */}
      <div className="flex min-h-14 items-center border-b border-border px-4 py-3">
        <h2 className={cn("title-hover flex items-center gap-2 overflow-hidden text-base font-bold transition-[max-width,opacity,margin] duration-500 ease-out motion-reduce:transition-none", searching ? "pointer-events-none mr-0 max-w-0 opacity-0" : "mr-3 min-w-0 max-w-96 flex-1 opacity-100 sm:mr-4 sm:flex-none")} aria-hidden={searching}>
          <Flame className="size-4 shrink-0 text-primary" strokeWidth={1.75} aria-hidden />
          <TitleSlide>
            Trending on <ScrambleText text={chain.label} />
          </TitleSlide>
        </h2>
        <div data-on={searching} className={cn("group cut-card pulse-soft relative ml-auto flex h-9 min-w-0 items-center gap-2 pl-4 pr-3 text-sm transition-[width,--pk] duration-500 ease-out [transition-duration:500ms,900ms] [--cut:9px] motion-reduce:transition-none", searching ? "w-full" : "w-28 sm:w-72")}>
          <Search className={cn("size-4 shrink-0 transition-colors", searching ? "search-look text-primary" : "text-muted-foreground group-hover:text-primary")} strokeWidth={1.75} aria-hidden />
          <div className="relative min-w-0 flex-1">
            <input
              ref={field}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && stopSearching()}
              placeholder="Search a token by name, ticker or address"
              aria-label="Search for a token"
              tabIndex={searching ? 0 : -1}
              autoComplete="off"
              spellCheck={false}
              className={cn("h-8 w-full min-w-0 bg-transparent text-sm outline-none transition-opacity duration-300 placeholder:text-muted-foreground", searching ? "opacity-100 delay-200" : "pointer-events-none opacity-0")}
            />
            {/* The words on the small box: a button over the whole box until it opens. */}
            <button
              type="button"
              onClick={startSearching}
              tabIndex={searching ? -1 : 0}
              aria-hidden={searching}
              className={cn("absolute -left-8 right-0 top-0 flex h-8 items-center gap-2 whitespace-nowrap pl-8 text-left font-normal text-muted-foreground transition-[opacity,color] duration-300 hover:text-foreground", searching ? "pointer-events-none opacity-0" : "opacity-100")}
              style={{ left: "-2rem" }}
            >
              <span className="sm:hidden">Search</span>
              <span className="hidden sm:inline">Search for a token</span>
            </button>
          </div>
          <div className={cn("flex items-center gap-1 overflow-hidden transition-[max-width,opacity] duration-500 ease-out motion-reduce:transition-none", searching ? "max-w-72 opacity-100" : "pointer-events-none max-w-0 opacity-0")} aria-hidden={!searching}>
            <ChainFilter value={filter} onChange={setFilter} className="h-7 border-0 text-xs" />
            <button type="button" onClick={stopSearching} tabIndex={searching ? 0 : -1} aria-label="Close search" className="grid size-7 shrink-0 place-items-center text-muted-foreground transition-colors hover:text-foreground">
              <X className="size-4" aria-hidden />
            </button>
          </div>
        </div>
      </div>

      <AnimatedHeight>
      {/* The chains: one underline slides to the one showing. */}
      <div className={cn("overflow-hidden transition-[max-height,opacity] duration-500 ease-out motion-reduce:transition-none", showResults ? "pointer-events-none max-h-0 opacity-0" : "max-h-14 opacity-100")} aria-hidden={showResults}>
      <div ref={tabRow} role="tablist" aria-label="Chain" className="relative flex overflow-x-auto border-b border-border [scrollbar-width:none]">
        {TREND_CHAINS.map((c, i) => {
          const on = i === at;
          return (
            <button
              key={c.id}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => go(i)}
              className={cn("relative flex shrink-0 items-center gap-2 px-4 py-2.5 text-xs font-bold transition-colors", on ? "text-foreground" : "text-muted-foreground hover:text-foreground")}
            >
              <ChainIcon chain={c.id} className={cn("size-4 transition-[filter,opacity]", !on && "opacity-60 grayscale")} />
              {c.label}
            </button>
          );
        })}
        <span ref={underline} aria-hidden className="pointer-events-none absolute bottom-0 left-0 h-0.5 bg-primary motion-safe:transition-[transform,width] motion-safe:duration-300 motion-safe:ease-[cubic-bezier(0.16,1,0.3,1)]" />
      </div>
      </div>

      <div key={showResults ? "search" : "trending"} className={moving ? "trend-in" : undefined}>
      {showResults ? (
        <SearchResults q={q} hits={results} />
      ) : trend === undefined ? (
        <div className="grid gap-px bg-border/60 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {Array.from({ length: 12 }, (_, i) => (
            <div key={i} className="flex items-center gap-3 bg-secondary px-4 py-3">
              <Skeleton className="size-8 shrink-0" />
              <div className="flex flex-1 flex-col gap-1.5">
                <Skeleton className="h-3.5 w-16" />
                <Skeleton className="h-3 w-24" />
              </div>
              <Skeleton className="h-6 w-16" />
            </div>
          ))}
        </div>
      ) : trend === "failed" || list.length === 0 ? (
        <p className="px-4 py-6 text-sm text-muted-foreground">Trending tokens on {chain.label} aren&apos;t available right now.</p>
      ) : (
        <ul key={chain.id} className="grid gap-px bg-border/60 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {list.map((t, i) => {
            const brief = briefs[t.mint];
            const up = (t.change24h ?? 0) >= 0;
            // Every token opens its own page in the app, which shows it on its chain. A chain with no token details yet (no DexScreener listing) has no page to open.
            const href = chain.id === "solana" ? `/token/${t.mint}` : chain.dexScreener ? `/token/${t.mint}?chain=${chain.id}` : null;
            return (
              <li key={t.mint} className={cn("grid grid-cols-[auto_1fr_auto_auto] items-center gap-x-3 bg-secondary px-4 py-3", moving && "trend-in")} style={moving ? { animationDelay: `${i * 35}ms` } : undefined}>
                <TokenLogo logo={t.logo ?? brief?.logo ?? null} alt={brief?.altLogos} mint={t.mint} size={32} />
                <div className="flex min-w-0 flex-col gap-0.5">
                  {href ? (
                    <Link href={href} title={t.mint} className="w-fit max-w-full truncate text-sm font-bold underline-offset-4 hover:text-primary hover:underline">
                      {brief?.symbol || t.symbol}
                    </Link>
                  ) : (
                    <span className="truncate text-sm font-bold">{t.symbol}</span>
                  )}
                  <span className="truncate text-xs text-muted-foreground">MC {fmtCompactUsd(t.marketCap)}</span>
                </div>
                <Spark points={t.spark} up={up} />
                <div className="flex flex-col items-end gap-0.5">
                  <span className="text-sm font-bold tabular-nums">{fmtPrice(t.priceUsd)}</span>
                  <span className={cn("text-xs font-bold tabular-nums", up ? "text-primary" : "text-destructive")}>{fmtChange(t.change24h)}</span>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      </div>
      </AnimatedHeight>
    </section>
  );
}

/** Lets what is inside change height without the box jumping: the height follows the content and eases to each new one (not at all with reduced motion). */
/** A title that is too long for its room is faded at both edges, and while it is pointed at (or focused) it slides to show the rest and back. A title that fits stays as it is. */
function TitleSlide({ children }: { children: React.ReactNode }) {
  const box = useRef<HTMLSpanElement>(null);
  const text = useRef<HTMLSpanElement>(null);
  const [over, setOver] = useState(0);
  useEffect(() => {
    const b = box.current;
    const t = text.current;
    if (!b || !t) return;
    const measure = () => setOver(Math.max(0, Math.ceil(t.scrollWidth - b.clientWidth)));
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(b);
    watch.observe(t);
    return () => watch.disconnect();
  }, []);
  return (
    <span ref={box} data-over={over > 0} className="title-fade min-w-0 flex-1 overflow-hidden whitespace-nowrap sm:flex-none">
      <span ref={text} className="title-slide inline-block" style={{ "--over": `${over}px` } as React.CSSProperties}>
        {children}
      </span>
    </span>
  );
}

export function AnimatedHeight({ children, center = false }: { children: React.ReactNode; /** Fill the box it sits in and keep the content in the middle of it (an empty state). */ center?: boolean }) {
  const inner = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | null>(null);
  useEffect(() => {
    const el = inner.current;
    if (!el) return;
    const watch = new ResizeObserver(() => setHeight(el.offsetHeight));
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  return (
    <div style={height === null ? undefined : { height }} className="flex grow flex-col overflow-hidden transition-[height] duration-300 ease-out motion-reduce:transition-none">
      <div ref={inner} className={center ? "my-auto" : undefined}>
        {children}
      </div>
    </div>
  );
}

/** A line of figures, tiny, under a price: still at rest, and while the row it is in is pointed at it slides on without end (the line is written twice, so it comes round). */
function Figures({ text }: { text: string }) {
  return (
    <div className="w-32 overflow-hidden whitespace-nowrap text-xs tabular-nums text-muted-foreground [mask-image:linear-gradient(to_right,transparent,black_10px,black_calc(100%-14px),transparent)]">
      <div className="figures-loop flex w-max" style={{ animationDuration: `${Math.max(6, text.length * 0.3)}s` }}>
        <span className="pr-8">{text}</span>
        <span className="pr-8" aria-hidden>{text}</span>
      </div>
    </div>
  );
}

/** What a search in the trending bar found, laid out like the trending tokens: each opens its own page. Skeletons while it is being looked for. */
function SearchResults({ q, hits }: { q: string; hits: TokenHit[] | null }) {
  const grid = "grid gap-px bg-border/60 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4";
  if (hits === null) {
    return (
      <div className={grid} role="status" aria-label="Searching">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="flex items-center gap-3 bg-secondary px-4 py-3">
            <Skeleton className="size-8 shrink-0" />
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-3.5 w-16" />
              <Skeleton className="h-3 w-24" />
            </div>
            <Skeleton className="h-6 w-16" />
          </div>
        ))}
      </div>
    );
  }
  const direct = isMint(q) && !isEvm(q) && !hits.some((h) => h.mint === q);
  if (hits.length === 0 && !direct) return <p className="px-4 py-6 text-sm text-muted-foreground">No token found. Check the name, or paste its address.</p>;
  return (
    <ul className={grid}>
      {direct && (
        <li className="bg-secondary">
          <Link href={`/token/${q}`} className="flex items-center gap-3 px-4 py-3 text-sm font-bold transition-colors hover:bg-primary/10">
            <TokenLogo logo={null} mint={q} size={32} /> Open {shortMint(q)}
          </Link>
        </li>
      )}
      {hits.map((h, i) => (
        <li key={`${h.chain}:${h.mint}`} className="trend-in bg-secondary" style={{ animationDelay: `${i * 35}ms` }}>
          <Link href={h.chain === "solana" ? `/token/${h.mint}` : `/token/${h.mint}?chain=${h.chain}`} title={h.mint} className="group grid grid-cols-[auto_1fr_auto] items-center gap-x-3 px-4 py-3 transition-colors hover:bg-primary/10">
            <TokenLogo logo={h.logo} mint={h.mint} size={32} />
            <div className="flex min-w-0 flex-col gap-0.5">
              <span className="truncate text-sm font-bold">{h.symbol}</span>
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <ChainIcon chain={h.chain} className="size-3.5" />
                <span className="truncate">{h.name} · {shortMint(h.mint)}</span>
              </span>
            </div>
            <div className="flex flex-col items-end gap-0.5">
              <span className="text-sm font-bold tabular-nums">{fmtPrice(h.priceUsd)}</span>
              <Figures text={[h.marketCap ? `MC ${fmtCompactUsd(h.marketCap)}` : null, `Vol ${fmtCompactUsd(h.volume24h)}`, `Liq ${fmtCompactUsd(h.liquidityUsd)}`].filter(Boolean).join("  ·  ")} />
            </div>
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** How the trades finished in the window went, as a strip under the chart: win rate, average hold, best and worst. */
function RecordStrip({ record, unit, range }: { record: TradeRecord | null; unit: Unit; range: PnlRange }) {
  const fmt = useMoney();
  const briefs = useTokenBriefs([record?.best?.mint, record?.worst?.mint].filter((m): m is string => !!m));
  const name = (mint: string) => briefs[mint]?.symbol || shortMint(mint);
  const cell = "flex min-w-0 flex-col gap-1 bg-secondary px-4 py-3";
  const label = "text-xs text-muted-foreground";
  const wrap = "mt-auto grid min-h-[82px] grid-cols-2 gap-px border-t border-border bg-border/60 sm:grid-cols-4";
  if (record === null) {
    return (
      <div className={wrap}>
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className={cell}>
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-5 w-20" />
          </div>
        ))}
      </div>
    );
  }
  if (record.count === 0) {
    return (
      <p className="mt-auto flex items-center justify-center gap-2 whitespace-nowrap border-t border-border px-4 py-4 text-center sm:min-h-[82px] sm:py-3 text-xs text-muted-foreground">
        <Trophy className="size-3.5 shrink-0" aria-hidden /> <span className="truncate">No trades finished in {RANGE_WORDS[range]}</span>
      </p>
    );
  }
  return (
    <dl className={wrap}>
      <div className={cell}>
        <dt className={label}>Win rate</dt>
        <dd className={cn("text-lg font-bold tabular-nums", record.winRate !== null && record.winRate >= 0.5 ? "text-primary" : "text-destructive")}>{record.winRate === null ? "n/a" : `${Math.round(record.winRate * 100)}%`}</dd>
        <dd className={label}>
          {record.wins} won &middot; {record.losses} lost
        </dd>
      </div>
      <div className={cell}>
        <dt className={label}>Average hold</dt>
        <dd className="text-lg font-bold tabular-nums">{record.avgHold === null ? "n/a" : holdLabel(record.avgHold)}</dd>
        <dd className={label}>
          {record.count} finished
        </dd>
      </div>
      {[
        { what: "Best trade", t: record.best },
        { what: "Worst trade", t: record.worst },
      ].map(({ what, t }) => (
        <div key={what} className={cell}>
          <dt className={label}>{what}</dt>
          {t ? (
            <>
              <dd className="flex min-w-0 items-center gap-2">
                <Link href={`/token/${t.mint}`} className="truncate text-sm font-bold underline-offset-4 hover:text-primary hover:underline">{name(t.mint)}</Link>
                <GainPill pct={t.pct} />
              </dd>
              {t.amount !== null && <dd className={cn("text-xs font-bold tabular-nums", t.amount >= 0 ? "text-primary" : "text-destructive")}>{`${t.amount >= 0 ? "+" : "-"}${fmt(Math.abs(t.amount), unit)}`}</dd>}
            </>
          ) : (
            <dd className="text-sm text-muted-foreground">{what === "Worst trade" && record.best ? "None yet" : "n/a"}</dd>
          )}
        </div>
      ))}
    </dl>
  );
}

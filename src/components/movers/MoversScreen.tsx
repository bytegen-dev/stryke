"use client";

import { Bot, Flame, ListFilter, RefreshCw, Rocket, Sparkles } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";

import { AGENT_EVENT } from "@/components/AgentChat";
import { Segmented } from "@/components/CandleView";
import { EmptyState, Pill } from "@/components/kit/kit";
import { Tabs } from "@/components/kit/Tabs";
import { Choice, SearchFilterBar } from "@/components/predict/PredictFilter";
import { SafetyBadge } from "@/components/safety/Safety";
import { useMoney } from "@/components/SettingsProvider";
import { TokenLogo } from "@/components/TokenLogo";
import { PageHeader } from "@/components/shell/PageHeader";
import { Skeleton } from "@/components/ui/skeleton";
import { useAgo } from "@/components/useAgo";
import { FLOWS, moverAsk, MOVES, ORDERS, TIERS, viewMovers, WINDOWS, type Flow, type Move, type Mover, type Order, type Sort, type Tier, type Window } from "@/lib/movers/movers.ts";
import { cn } from "@/lib/utils";
import { useRemembered } from "@/components/useRemembered";

const compact = (n: number) => `$${n >= 1_000_000 ? `${n / 1_000_000}M` : n >= 1000 ? `${Math.round(n / 1000)}k` : n}`;
const WINDOW_LABEL: Record<Window, string> = { m5: "5m", h1: "1h", h6: "6h", h24: "24h" };
/** The server keeps one answer for a minute, so asking more often would show nothing new. */
const REFRESH_MS = 60_000;
const GRID = "grid gap-4 sm:grid-cols-2 xl:grid-cols-3";

const percent = (n: number | null) => (n === null ? "-" : `${n > 0 ? "+" : ""}${Math.abs(n) >= 100 ? Math.round(n) : n.toFixed(1)}%`);
const tone = (n: number | null) => (n === null ? "text-muted-foreground" : n >= 0 ? "text-primary" : "text-destructive");

interface Answer {
  rows: Mover[];
  at: number;
}
interface Feed {
  url: string;
  data: Answer | null;
  /** The server's own sentence when the last read failed and there is nothing to show. */
  error: string | null;
  /** Coins that were not in the answer before this one. */
  fresh: Set<string>;
}

/** The coins, read again every minute while the page is looked at. A later read that fails leaves the last coins on screen. */
function useFeed(url: string) {
  const [feed, setFeed] = useState<Feed | null>(null);
  const [now, setNow] = useState(0);
  const [busy, setBusy] = useState(false);
  const read = useCallback(async () => {
    setBusy(true);
    let data: Answer | null = null;
    let error = "";
    try {
      const res = await fetch(url, { cache: "no-store" });
      const json = (await res.json().catch(() => null)) as (Answer & { error?: string }) | null;
      if (res.ok && json) data = json;
      else error = json?.error ?? "";
    } catch {}
    setFeed((last) => {
      const before = last?.url === url ? last.data : null;
      if (!data) return { url, data: before, error: before ? null : error, fresh: new Set() };
      const known = new Set(before?.rows.map((m) => m.mint));
      const fresh = before && before.at !== data.at ? new Set(data.rows.filter((m) => !known.has(m.mint)).map((m) => m.mint)) : (last?.url === url ? last.fresh : new Set<string>());
      return { url, data, error: null, fresh };
    });
    setNow(Date.now());
    setBusy(false);
  }, [url]);
  useEffect(() => {
    const first = setTimeout(() => void read(), 0);
    const again = setInterval(() => document.visibilityState === "visible" && void read(), REFRESH_MS);
    const clock = setInterval(() => setNow(Date.now()), 10_000);
    return () => {
      clearTimeout(first);
      clearInterval(again);
      clearInterval(clock);
    };
  }, [read]);
  const current = feed?.url === url ? feed : null;
  return { data: current?.data ?? null, error: current?.error ?? null, fresh: current?.fresh, now, busy, reload: read };
}

/** How much of the last hour's trades were buys, as a bar that fills from the left. */
function Pressure({ buys, sells }: { buys: number; sells: number }) {
  const t = useTranslations("movers");
  const share = buys + sells > 0 ? (buys / (buys + sells)) * 100 : 50;
  return (
    <div className="flex flex-col gap-1.5">
      <div className="h-1.5 w-full bg-destructive/60" aria-hidden>
        <div className="h-full origin-left bg-primary transition-[width] duration-700 ease-out motion-safe:animate-[bar-grow_0.7s_ease-out]" style={{ width: `${share}%` }} />
      </div>
      <div className="flex justify-between text-xs tabular-nums">
        <span className="text-primary">{t("buys", { n: buys })}</span>
        <span className="text-destructive">{t("sells", { n: sells })}</span>
      </div>
    </div>
  );
}

function Figure({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="truncate text-xs text-muted-foreground">{label}</dt>
      <dd className="truncate text-sm font-bold tabular-nums">{value}</dd>
    </div>
  );
}

function CoinCard({ coin: m, at, fresh }: { coin: Mover; at: number; fresh: boolean }) {
  const t = useTranslations("movers");
  const money = useMoney();
  const ago = useAgo();
  return (
    <li className="tex-hover corners corners-move relative flex min-w-0 flex-col gap-4 border border-border bg-secondary p-4 transition-colors duration-300 hover:border-primary/50">
      <div className="flex items-start gap-3">
        <TokenLogo from={[m.logo]} mint={m.mint} size={48} />
        <div className="flex min-w-0 flex-col">
          <span className="flex items-center gap-1.5">
            <Link href={`/token/${m.mint}`} className="truncate font-heading text-lg font-bold after:absolute after:inset-0 focus-visible:outline-2 focus-visible:outline-ring">{m.symbol}</Link>
            <span className="relative z-10 flex"><SafetyBadge safety={m.safety} /></span>
          </span>
          <span className="truncate text-xs text-muted-foreground">{m.name}</span>
        </div>
        <div className="ml-auto flex shrink-0 flex-col items-end">
          <span className={cn("font-heading text-2xl font-bold tabular-nums", tone(m.changePct))}>{percent(m.changePct)}</span>
          <span className="text-xs text-muted-foreground">1h</span>
        </div>
      </div>
      <Pressure buys={m.buys} sells={m.sells} />
      <dl className="grid grid-cols-3 gap-3">
        <Figure label={t("value")} value={money(m.fdvUsd, "USD", true)} />
        <Figure label={t("liquidity")} value={money(m.liquidityUsd, "USD", true)} />
        <Figure label={t("volume")} value={money(m.volumeUsd, "USD", true)} />
      </dl>
      <dl className="grid grid-cols-4 border border-border bg-card text-center">
        {WINDOWS.map((w) => (
          <div key={w} className="flex min-w-0 flex-col py-1.5 not-first:border-l not-first:border-border">
            <dt className="text-[11px] text-muted-foreground">{WINDOW_LABEL[w]}</dt>
            <dd className={cn("truncate text-xs font-bold tabular-nums", tone(m.changes[w]))}>{percent(m.changes[w])}</dd>
          </div>
        ))}
      </dl>
      <div className="mt-auto flex items-center gap-2 text-xs text-muted-foreground">
        <span className="truncate">{m.createdAt ? t("born", { ago: ago(m.createdAt / 1000, at / 1000) }) : ""}</span>
        {fresh && <Pill tone="good">{t("justIn")}</Pill>}
        <button type="button" onClick={() => window.dispatchEvent(new CustomEvent(AGENT_EVENT, { detail: { ask: moverAsk(m) } }))} className="relative z-10 ml-auto flex h-9 shrink-0 items-center gap-1.5 border border-primary/40 bg-primary/10 px-3 font-bold text-primary transition-colors hover:bg-primary/20">
          <Bot className="size-3.5" aria-hidden /> {t("ask")}
        </button>
      </div>
    </li>
  );
}

/** The cards while they are first read, each part the size of what will be in it. */
function LoadingCards() {
  return (
    <ul className={GRID} aria-busy>
      {Array.from({ length: 6 }, (_, i) => (
        <li key={i} className="flex flex-col gap-4 border border-border bg-secondary p-4" aria-hidden>
          <div className="flex items-center gap-3"><Skeleton className="size-12 shrink-0" /><div className="flex flex-col gap-1.5"><Skeleton className="h-5 w-20" /><Skeleton className="h-3 w-28" /></div><Skeleton className="ml-auto h-8 w-20" /></div>
          <Skeleton className="h-7 w-full" />
          <Skeleton className="h-10 w-full" />
          <Skeleton className="h-12 w-full" />
          <Skeleton className="h-9 w-full" />
        </li>
      ))}
    </ul>
  );
}

/** Small Solana coins being traded now, in three sizes, one card each, with the last hour's buys against sells and a way to ask the CoTrader about one. */
export function MoversScreen() {
  const t = useTranslations("movers");
  const nav = useTranslations("nav");
  const pages = useTranslations("pages");
  const ago = useAgo();
  const [tier, setTier] = useRemembered<Tier>("movers-tier", "low", Object.keys(TIERS) as Tier[]);
  const [sort, setSort] = useRemembered<Sort>("movers-sort", "hot", ["hot", "new"]);
  const { data, error, fresh, now, busy, reload } = useFeed(`/api/movers?tier=${tier}&sort=${sort}`);
  const [order, setOrder] = useRemembered<Order>("movers-order", "rank", [...ORDERS]);
  const [move, setMove] = useRemembered<Move>("movers-move", "any", [...MOVES]);
  const [flow, setFlow] = useRemembered<Flow>("movers-flow", "any", [...FLOWS]);
  const [query, setQuery] = useState("");
  const count = Number(order !== "rank") + Number(move !== "any") + Number(flow !== "any");
  const reset = () => {
    setOrder("rank");
    setMove("any");
    setFlow("any");
  };
  const rows = data ? viewMovers(data.rows, order, move, flow, query) : [];
  const range = TIERS[tier];
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={nav("movers")} info={t("range", { min: compact(range.min), max: compact(range.max), liquidity: compact(range.liquidity) })}>{pages("moversIntro")}</PageHeader>
      <div className="flex flex-col gap-4">
        <Tabs<Tier> label={t("tiersLabel")} value={tier} onChange={setTier} tabs={(Object.keys(TIERS) as Tier[]).map((id) => ({ id, label: t(`tier_${id}`) }))} />
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex w-full flex-wrap items-center gap-3 sm:w-auto sm:flex-1">
            <SearchFilterBar query={query} onQuery={setQuery} count={count} onClear={reset} label={t("searchLabel")} placeholder={t("searchPlaceholder")}>
              <Choice<Order> label={t("sortBy")} value={order} onChange={setOrder} options={ORDERS.map((value) => ({ value, label: t(`order_${value}`) }))} />
              <Choice<Move> label={t("moveLabel")} value={move} onChange={setMove} options={MOVES.map((value) => ({ value, label: t(`move_${value}`) }))} />
              <Choice<Flow> label={t("flowLabel")} value={flow} onChange={setFlow} options={FLOWS.map((value) => ({ value, label: t(`flow_${value}`) }))} />
            </SearchFilterBar>
            <Segmented<Sort> label={t("sortLabel")} value={sort} onChange={setSort} options={[{ value: "hot", label: t("hot"), Icon: Flame }, { value: "new", label: t("new"), Icon: Sparkles }]} />
          </div>
          <button type="button" onClick={() => void reload()} disabled={busy} className="flex h-9 items-center gap-2 text-xs text-muted-foreground hover:text-primary">
            {data && <span>{t("updated", { ago: ago(data.at / 1000, Math.max(now, data.at) / 1000) })}</span>}
            <RefreshCw className={cn("size-3.5", busy && "motion-safe:animate-spin")} aria-label={t("refresh")} />
          </button>
        </div>
        {error !== null ? (
          <div className="border border-border bg-secondary">
            <EmptyState icon={RefreshCw} title={t("failedTitle")} action={<button type="button" onClick={() => void reload()} className="h-11 px-1 text-sm font-bold underline underline-offset-4 hover:text-primary">{t("tryAgain")}</button>}>{error || t("failedBody")}</EmptyState>
          </div>
        ) : !data ? (
          <LoadingCards />
        ) : data.rows.length === 0 ? (
          <div className="border border-border bg-secondary">
            <EmptyState icon={Rocket} title={t("emptyTitle")}>{t("emptyBody")}</EmptyState>
          </div>
        ) : rows.length === 0 ? (
          <div className="border border-border bg-secondary">
            <EmptyState icon={ListFilter} title={t("noneTitle")} action={<button type="button" onClick={() => { reset(); setQuery(""); }} className="h-11 px-1 text-sm font-bold underline underline-offset-4 hover:text-primary">{t("reset")}</button>}>{t("noneBody")}</EmptyState>
          </div>
        ) : (
          <ul key={`${tier}:${sort}`} className={cn(GRID, "stagger-in")}>
            {rows.map((m) => (
              <CoinCard key={m.mint} coin={m} at={data.at} fresh={fresh?.has(m.mint) ?? false} />
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

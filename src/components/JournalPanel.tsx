"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useFormatter, useTranslations } from "next-intl";
import { Brain, ChevronDown, Lightbulb, ListChecks, NotebookPen, SkipForward, TrendingUp, Trophy } from "lucide-react";
import { EmptyState, GainPill, Pill, Section, StatTile } from "@/components/kit/kit";
import { SignInGate } from "@/components/SignInGate";
import { JournalSkeleton } from "@/components/skeletons";
import { useAgo } from "@/components/useAgo";
import { useMe } from "@/components/useMe";
import { useMoney } from "@/components/SettingsProvider";
import type { Lesson, MemoryCompare } from "@/lib/journal/lessons.ts";
import type { Trace } from "@/lib/journal/recall.ts";
import { latestScore } from "@/lib/journal/score.ts";
import type { JournalStats } from "@/lib/journal/stats.ts";
import { HORIZONS, type JournalEntry, type JournalStatus } from "@/lib/journal/types.ts";
import { cn } from "@/lib/utils";
import { useRemembered } from "@/components/useRemembered";

type Filter = "all" | JournalStatus;
const FILTERS: Filter[] = ["all", "taken", "declined", "skipped", "pending"];
const STATUS_TONE = { taken: "good", declined: "muted", skipped: "muted", pending: "warn" } as const;

interface Loaded {
  entries: JournalEntry[];
  stats: JournalStats;
  lessons: Lesson[];
  compare: MemoryCompare;
  traces: Record<string, Trace>;
}

const signed = (n: number) => `${n > 0 ? "+" : ""}${Math.round(n * 10) / 10}%`;

/** What the journal has learned, one line each: a pattern that lost most of the time to be careful with, or won most of the time and is worth repeating. */
function LessonRow({ l }: { l: Lesson }) {
  const t = useTranslations("journal");
  const values = { wins: l.wins, total: l.total, avg: signed(l.avgReturnPct) };
  const text =
    l.scope.by === "market"
      ? t(l.type === "rule" ? "ruleMarket" : "setupMarket", { ...values, market: l.scope.market, direction: l.scope.direction === 1 ? "up" : "down" })
      : t(l.type === "rule" ? "ruleLeverage" : "setupLeverage", values);
  return (
    <li className="flex items-start gap-3 border-b border-border/60 px-4 py-3.5 last:border-b-0">
      <Pill tone={l.type === "rule" ? "bad" : "good"} className="mt-0.5 shrink-0 whitespace-nowrap">
        {t(l.type === "rule" ? "tagRule" : "tagSetup")}
      </Pill>
      <p className="text-sm leading-relaxed text-pretty">{text}</p>
    </li>
  );
}

/** Suggestions made with the journal's memory beside those made without: whether remembering helps. */
function MemoryRow({ label, side }: { label: string; side: MemoryCompare["with"] }) {
  const t = useTranslations("journal");
  const f = useFormatter();
  return (
    <div className="flex flex-1 flex-col gap-1 px-4 py-3.5">
      <h4 className="text-xs font-bold text-muted-foreground">{label}</h4>
      {side.scored ? (
        <>
          <p className="text-2xl font-bold tabular-nums">{f.number(side.wins / side.scored, { style: "percent", maximumFractionDigits: 0 })}</p>
          <p className="text-xs text-muted-foreground">{t("memoryHint", { wins: side.wins, scored: side.scored, avg: signed(side.avgReturnPct ?? 0) })}</p>
        </>
      ) : (
        <p className="text-sm text-muted-foreground">{t("tileNone")}</p>
      )}
    </div>
  );
}

/** The names of the tools the CoTrader looks at that the chat already has words for. */
const LOOKED = new Set(["list_wallets", "get_positions", "get_trades", "get_alerts", "get_token", "get_paper_account", "get_paper_perps", "get_perps", "get_copy_trading", "get_top_traders", "get_trader", "get_perp_market", "analyze_market", "get_news", "get_predict_markets", "recall_journal"]);

/**
 * How one suggestion came about, as a line down the page: what the CoTrader looked at, what it remembered (the line forks here, with the earlier cases in that market as the
 * journal held them at that moment), and what it suggested. Built from what it really looked at and what the journal really held, not from its own account of its thinking.
 */
function TraceView({ e, trace }: { e: JournalEntry; trace?: Trace }) {
  const t = useTranslations("journal");
  const tc = useTranslations("chat");
  const f = useFormatter();
  const looked = [...new Set(e.looked.map((l) => tc(LOOKED.has(l) ? `looked.${l}` : "looked.other")))].join(", ");
  const recalled = e.looked.includes("recall_journal");
  const market = e.symbol || e.subject;
  const step = (key: string, title: React.ReactNode, tone: "on" | "off" = "on", children?: React.ReactNode) => (
    <li key={key} className="relative flex flex-col gap-1.5 pb-4 pl-6 last:pb-0">
      <span aria-hidden className={cn("absolute top-1.5 left-0 size-2.5 border", tone === "on" ? "border-primary bg-primary" : "border-muted-foreground bg-background")} />
      <p className={cn("text-sm", tone === "off" && "text-muted-foreground")}>{title}</p>
      {children}
    </li>
  );
  return (
    <div className="flex flex-col gap-2">
      <h4 className="text-xs font-bold text-muted-foreground">{t("traceTitle")}</h4>
      <ol className="relative flex flex-col before:absolute before:top-3 before:bottom-3 before:left-[4.5px] before:w-px before:bg-border">
        {looked && step("looked", t("traceLooked", { what: looked }))}
        {recalled
          ? trace && trace.matched > 0
            ? step(
                "recalled",
                t("traceRecalled", { count: trace.matched, market }),
                "on",
                // The line forks here: the earlier cases hang off it.
                <ul className="ml-1 flex flex-col gap-1.5 border-l border-dashed border-border pl-4">
                  {trace.cases.map((c, i) => (
                    <li key={i} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
                      <span>{c.summary}</span>
                      {c.returnPct === null ? <Pill>{t(`status.${c.status as JournalStatus}`)}</Pill> : <GainPill pct={c.returnPct} />}
                      {c.afterSeconds !== null && <span>{t(`horizon.${c.afterSeconds}`)}</span>}
                    </li>
                  ))}
                  {trace.matched > trace.cases.length && <li className="text-xs text-muted-foreground">{t("traceMore", { count: f.number(trace.matched - trace.cases.length) })}</li>}
                </ul>,
              )
            : step("recalled", t("traceNothing", { market }), "off")
          : step("skipped", t("traceNotRead"), "off")}
        {step("suggested", <span className="font-bold">{e.summary}</span>)}
      </ol>
    </div>
  );
}

/** One suggestion: what it was, what was done with it, and what each score says. Opens to show the reason it was made. */
function EntryRow({ e, now, trace }: { e: JournalEntry; now: number; trace?: Trace }) {
  const t = useTranslations("journal");
  const ago = useAgo();
  const money = useMoney();
  const [open, setOpen] = useState(false);
  const latest = latestScore(e);
  const scorable = e.direction !== 0;
  return (
    <li className="border-b border-border/60 last:border-b-0">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors hover:bg-background/40 focus-visible:bg-background/40">
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <span className="text-sm font-bold">{e.summary}</span>
            <Pill tone={STATUS_TONE[e.status]}>{t(`status.${e.status}`)}</Pill>
            <Pill>{t(`kind.${e.kind}`)}</Pill>
            <span className="text-xs text-muted-foreground">{ago(e.createdAt / 1000, now / 1000)}</span>
          </div>
          {scorable ? (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
              {HORIZONS.map((h) => {
                const s = e.scores.find((x) => x.horizon === h);
                return (
                  <span key={h} className="inline-flex items-center gap-1.5">
                    {t(`horizon.${h}`)}
                    {s ? s.returnPct === null ? <Pill>{t("noPrice")}</Pill> : <GainPill pct={s.returnPct} /> : <span aria-label={t("waiting")}>–</span>}
                  </span>
                );
              })}
            </div>
          ) : (
            <p className="text-xs text-muted-foreground">{t("notScored")}</p>
          )}
        </div>
        <ChevronDown className={cn("mt-1 size-4 shrink-0 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div className="flex flex-col gap-4 border-t border-border/60 bg-background/30 px-4 py-3.5 text-sm">
          <TraceView e={e} trace={trace} />
          {e.reason && (
            <div className="flex flex-col gap-1">
              <h4 className="text-xs font-bold text-muted-foreground">{t("why")}</h4>
              <p className="leading-relaxed text-pretty">{e.reason}</p>
            </div>
          )}
          <dl className="flex flex-wrap gap-x-8 gap-y-2 text-xs">
            {e.entryPrice !== null && (
              <div className="flex flex-col gap-0.5">
                <dt className="text-muted-foreground">{t("priceThen")}</dt>
                <dd className="font-bold tabular-nums">{money(e.entryPrice, "USD")}</dd>
              </div>
            )}
            {e.sizeUsd !== null && (
              <div className="flex flex-col gap-0.5">
                <dt className="text-muted-foreground">{t("size")}</dt>
                <dd className="font-bold tabular-nums">{money(e.sizeUsd, "USD")}</dd>
              </div>
            )}
            {latest && e.status !== "taken" && latest.returnPct !== null && (
              <div className="flex flex-col gap-0.5">
                <dt className="text-muted-foreground">{t("wouldHave")}</dt>
                <dd className={cn("font-bold tabular-nums", latest.returnPct > 0 ? "text-primary" : "text-destructive")}>{latest.returnPct > 0 ? t("wouldHaveWon") : t("wouldHaveLost")}</dd>
              </div>
            )}
          </dl>
        </div>
      )}
    </li>
  );
}

/** The journal screen: the numbers over every suggestion, then each one with how it was answered and scored. */
export function JournalPanel() {
  const t = useTranslations("journal");
  const f = useFormatter();
  const me = useMe();
  const [filter, setFilter] = useRemembered<Filter>("journal-filter", "all", FILTERS);
  const [data, setData] = useState<Loaded | null>(null);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const signedIn = me !== undefined && me !== null;

  useEffect(() => {
    if (!signedIn) return;
    let alive = true;
    fetch(filter === "all" ? "/api/journal" : `/api/journal?status=${filter}`, { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<Loaded>) : Promise.reject(new Error(String(r.status)))))
      .then((j) => {
        if (!alive) return;
        setData(j);
        setFailed(false);
        setNow(Date.now());
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [signedIn, filter]);

  if (me === undefined) return <JournalSkeleton />;
  if (me === null) return <SignInGate text={t("gate")} />;
  if (failed && !data) return <p role="alert" className="border border-destructive/50 bg-destructive/10 px-3.5 py-3 text-sm font-bold">{t("failed")}</p>;
  if (!data) return <JournalSkeleton />;

  const { stats, entries, lessons, compare, traces } = data;
  const percent = (n: number) => f.number(n / 100, { style: "percent", maximumFractionDigits: 0 });
  const winRate = stats.placed.scored ? percent((stats.placed.wins / stats.placed.scored) * 100) : "–";
  const missedRate = stats.passed.scored ? percent((stats.passed.wouldHaveWon / stats.passed.scored) * 100) : "–";

  return (
    <div className="flex flex-col gap-6">
      <div className="grid auto-rows-fr grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile icon={ListChecks} label={t("tileTotal")} value={f.number(stats.total)} hint={t("tileTotalHint", { count: stats.waiting })} />
        <StatTile icon={Trophy} label={t("tilePlaced")} value={winRate} tone={stats.placed.scored && stats.placed.wins * 2 >= stats.placed.scored ? "good" : stats.placed.scored ? "bad" : undefined} hint={stats.placed.scored ? t("tilePlacedHint", { wins: stats.placed.wins, scored: stats.placed.scored }) : t("tileNone")} />
        <StatTile icon={TrendingUp} label={t("tileAvg")} value={stats.placed.avgReturnPct === null ? "–" : `${stats.placed.avgReturnPct > 0 ? "+" : ""}${f.number(stats.placed.avgReturnPct, { maximumFractionDigits: 1 })}%`} tone={stats.placed.avgReturnPct === null ? undefined : stats.placed.avgReturnPct > 0 ? "good" : "bad"} hint={t("tileAvgHint")} />
        <StatTile icon={SkipForward} label={t("tilePassed")} value={missedRate} hint={stats.passed.scored ? t("tilePassedHint", { wins: stats.passed.wouldHaveWon, scored: stats.passed.scored }) : t("tileNone")} />
      </div>

      {lessons.length > 0 && (
        <Section title={t("lessonsTitle")} icon={Lightbulb} info={t("lessonsInfo")}>
          <ul>
            {lessons.map((l, i) => (
              <LessonRow key={`${l.type}-${l.scope.by === "market" ? `${l.scope.market}-${l.scope.kind}-${l.scope.direction}` : "lev"}-${i}`} l={l} />
            ))}
          </ul>
        </Section>
      )}

      {compare.with.scored + compare.without.scored > 0 && (
        <Section title={t("memoryTitle")} icon={Brain} info={t("memoryInfo")}>
          <div className="flex flex-col divide-y divide-border/60 sm:flex-row sm:divide-x sm:divide-y-0">
            <MemoryRow label={t("memoryWith")} side={compare.with} />
            <MemoryRow label={t("memoryWithout")} side={compare.without} />
          </div>
        </Section>
      )}

      <Section title={t("title")} icon={NotebookPen} info={t("info")}>
        <div role="tablist" aria-label={t("filter")} className="flex gap-5 overflow-x-auto border-b border-border/60 px-4 [scrollbar-width:none]">
          {FILTERS.map((k) => (
            <button key={k} type="button" role="tab" aria-selected={filter === k} onClick={() => setFilter(k)} className={cn("-mb-px shrink-0 whitespace-nowrap border-b-2 py-2.5 text-sm font-bold transition-colors", filter === k ? "border-primary text-foreground" : "border-transparent text-muted-foreground hover:text-foreground")}>
              {t(`filters.${k}`)}
            </button>
          ))}
        </div>
        {entries.length === 0 ? (
          <EmptyState
            icon={NotebookPen}
            title={t("emptyTitle")}
            action={
              <Link href="/agents" className="corners-diag inline-block text-sm font-bold text-primary underline-offset-4 hover:underline">
                {t("emptyAction")}
              </Link>
            }
          >
            {filter === "all" ? t("empty") : t("emptyFiltered")}
          </EmptyState>
        ) : (
          <ul>
            {entries.map((e) => (
              <EntryRow key={e.id} e={e} now={now} trace={traces[e.id]} />
            ))}
          </ul>
        )}
      </Section>
    </div>
  );
}

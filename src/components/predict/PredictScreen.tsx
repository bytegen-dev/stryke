"use client";

import { Coins, Search, Target, TrendingUp, Wallet } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Segmented } from "@/components/CandleView";
import { EmptyState, GainPill, Pill, Section, StatTile } from "@/components/kit/kit";
import { Tabs } from "@/components/kit/Tabs";
import { MarketCard } from "@/components/predict/MarketCard";
import { usePredictPositions } from "@/components/predict/usePredictPositions";
import { PageHeader } from "@/components/shell/PageHeader";
import { PredictSkeleton } from "@/components/skeletons";
import { useMoney } from "@/components/SettingsProvider";
import { Input } from "@/components/ui/input";
import { marketById, poolAt, SAMPLE_MARKETS, type PredictMarket } from "@/lib/predict/markets.ts";
import { quoteSell } from "@/lib/predict/pmamm.ts";

type View = "markets" | "positions";
type Category = "all" | PredictMarket["category"];

/** The Predict screen: yes/no markets on crypto questions, and what the person holds in them. */
export function PredictScreen() {
  const t = useTranslations("predict");
  const nav = useTranslations("nav");
  const pages = useTranslations("pages");
  const { positions, ready } = usePredictPositions();
  const [view, setView] = useState<View>("markets");
  // Only used once the positions are read (the skeleton shows until then), so the server's clock never reaches the page.
  const [now] = useState(() => Math.floor(Date.now() / 1000));
  if (!ready) return <PredictSkeleton />;
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={nav("predict")}>{pages("predictIntro")}</PageHeader>
      <div className="stagger-in flex flex-col gap-6">
        <Tabs
          label={t("viewsLabel")}
          value={view}
          onChange={setView}
          tabs={[
            { id: "markets", label: t("tabMarkets") },
            { id: "positions", label: <>{t("tabPositions")}{positions.length > 0 && <span className="border border-border px-1.5 text-[10px] tabular-nums">{positions.length}</span>}</> },
          ]}
        />
        {view === "markets" ? <Markets now={now} /> : <Positions now={now} goMarkets={() => setView("markets")} />}
      </div>
    </div>
  );
}

function Markets({ now }: { now: number }) {
  const t = useTranslations("predict");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<Category>("all");
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return SAMPLE_MARKETS.filter((m) => (category === "all" || m.category === category) && (!q || m.question.toLowerCase().includes(q) || m.subject.toLowerCase().includes(q)));
  }, [query, category]);
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <label className="relative block min-w-0 flex-1 sm:max-w-sm">
          <span className="sr-only">{t("searchLabel")}</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("searchPlaceholder")} className="h-10 rounded-none pl-9" />
        </label>
        <Segmented
          label={t("categoryLabel")}
          value={category}
          onChange={setCategory}
          options={[{ value: "all", label: t("catAll") }, { value: "price", label: t("catPrice") }, { value: "solana", label: t("catSolana") }, { value: "defi", label: t("catDefi") }]}
        />
      </div>
      {shown.length === 0 ? (
        <EmptyState icon={Target} title={t("noMarkets")} action={<button type="button" onClick={() => { setQuery(""); setCategory("all"); }} className="inline-flex h-11 items-center px-1 text-sm font-bold underline underline-offset-4 hover:text-primary">{t("showAll")}</button>}>
          {t("noMarketsText")}
        </EmptyState>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {shown.map((m) => <MarketCard key={m.id} market={m} now={now} />)}
        </div>
      )}
    </div>
  );
}

function Positions({ now, goMarkets }: { now: number; goMarkets: () => void }) {
  const t = useTranslations("predict");
  const money = useMoney();
  const rows = positions_(usePredictPositions().positions, now);
  const cost = rows.reduce((s, r) => s + r.cost, 0);
  const worth = rows.reduce((s, r) => s + r.worth, 0);
  if (rows.length === 0) {
    return (
      <EmptyState icon={Target} title={t("noPositions")} action={<button type="button" onClick={goMarkets} className="inline-flex h-11 items-center px-1 text-sm font-bold underline underline-offset-4 hover:text-primary">{t("browseMarkets")}</button>}>
        {t("noPositionsText")}
      </EmptyState>
    );
  }
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <StatTile icon={Wallet} label={t("tileInvested")} value={money(cost, "USD")} />
        <StatTile icon={Coins} label={t("tileWorth")} value={money(worth, "USD")} />
        <StatTile icon={TrendingUp} label={t("tileResult")} value={money(worth - cost, "USD")} tone={worth - cost > 0 ? "good" : worth - cost < 0 ? "bad" : undefined} />
      </div>
      <Section icon={Target} title={t("tabPositions")}>
        <ul className="flex flex-col divide-y divide-border">
          {rows.map((r) => (
            <li key={`${r.marketId}-${r.side}`}>
              <Link href={`/predict/${r.marketId}`} className="tex-hover flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 transition-colors hover:bg-background/40">
                <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1">
                  <span className="text-sm font-bold">{r.question}</span>
                  <span className="text-xs text-muted-foreground">{t("positionLine", { shares: r.shares.toFixed(2), cost: money(r.cost, "USD") })}</span>
                </div>
                <Pill tone={r.side === "yes" ? "good" : "muted"}>{r.side === "yes" ? t("yes") : t("no")}</Pill>
                <span className="w-24 text-right text-sm font-bold tabular-nums">{money(r.worth, "USD")}</span>
                <GainPill pct={r.cost > 0 ? ((r.worth - r.cost) / r.cost) * 100 : null} />
              </Link>
            </li>
          ))}
        </ul>
      </Section>
    </div>
  );
}

/** Each position with its market's question and what it would fetch if sold now. */
function positions_(list: ReturnType<typeof usePredictPositions>["positions"], now: number) {
  return list.flatMap((p) => {
    const m = marketById(p.marketId);
    if (!m) return [];
    return [{ ...p, question: m.question, worth: quoteSell(poolAt(m, now), p.side, p.shares).proceeds }];
  });
}

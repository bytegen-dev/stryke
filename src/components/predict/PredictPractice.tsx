"use client";

import { Coins, Target, TrendingUp, Wallet } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { EmptyState, GainPill, Pill, Section, StatTile } from "@/components/kit/kit";
import { Tabs } from "@/components/kit/Tabs";
import { Choice, SearchFilterBar } from "@/components/predict/PredictFilter";
import { MarketCard } from "@/components/predict/MarketCard";
import { usePredict, type Holding } from "@/components/predict/usePredict";
import { PredictSkeleton } from "@/components/skeletons";
import { useMoney } from "@/components/SettingsProvider";
import type { PredictMarket } from "@/lib/predict/markets.ts";

type View = "markets" | "positions";
type Category = "all" | PredictMarket["category"];
type Sort = "soon" | "traded";
type Source = "all" | "stryke" | "polymarket";
const CATEGORIES: Category[] = ["all", "crypto", "politics", "sports", "other"];
const SORTS: Sort[] = ["traded", "soon"];
const SOURCES: Source[] = ["all", "stryke", "polymarket"];

/** The Predict tab of the Demo screen: yes/no markets to practice on, from Stryke and from Polymarket, and what the person holds in them. */
export function PredictPractice() {
  const t = useTranslations("predict");
  const [view, setView] = useState<View>("markets");
  // Only used once the positions are read (the skeleton shows until then), so the server's clock never reaches the page.
  const [now] = useState(() => Math.floor(Date.now() / 1000));
  const predict = usePredict(now);
  if (!predict.ready) return <PredictSkeleton />;
  return (
      <div className="stagger-in flex flex-col gap-6">
        <Tabs
          label={t("viewsLabel")}
          value={view}
          onChange={setView}
          tabs={[
            { id: "markets", label: t("tabMarkets") },
            { id: "positions", label: <>{t("tabPositions")}{predict.holdings.length > 0 && <span className="border border-border px-1.5 text-[10px] tabular-nums">{predict.holdings.length}</span>}</> },
          ]}
        />
        {view === "markets" ? <Markets now={now} markets={predict.markets} /> : <Positions holdings={predict.holdings} markets={predict.markets} goMarkets={() => setView("markets")} />}
      </div>
  );
}

function Markets({ now, markets }: { now: number; markets: PredictMarket[] }) {
  const t = useTranslations("predict");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<Category>("all");
  const [sort, setSort] = useState<Sort>("traded");
  const [source, setSource] = useState<Source>("all");
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = markets.filter((m) => (category === "all" || m.category === category) && (source === "all" || (source === "polymarket") === Boolean(m.source)) && (!q || m.question.toLowerCase().includes(q) || m.subject.toLowerCase().includes(q)));
    return [...list].sort((x, y) => (sort === "traded" ? y.volume - x.volume : x.end - y.end));
  }, [markets, query, category, sort, source]);
  const filters = (category !== "all" ? 1 : 0) + (sort !== "traded" ? 1 : 0) + (source !== "all" ? 1 : 0);
  return (
    <div className="flex flex-col gap-5">
      <SearchFilterBar query={query} onQuery={setQuery} count={filters} onClear={() => { setCategory("all"); setSort("traded"); setSource("all"); }}>
        <Choice label={t("sourceLabel")} value={source} onChange={setSource} options={SOURCES.map((x) => ({ value: x, label: t(`src_${x}`) }))} />
        <Choice label={t("categoryLabel")} value={category} onChange={setCategory} options={CATEGORIES.map((c) => ({ value: c, label: t(`cat_${c}`) }))} />
        <Choice label={t("sortLabel")} value={sort} onChange={setSort} options={SORTS.map((x) => ({ value: x, label: t(`sort_${x}`) }))} />
      </SearchFilterBar>
      {shown.length === 0 ? (
        <EmptyState icon={Target} title={t("noMarkets")} action={<button type="button" onClick={() => { setQuery(""); setCategory("all"); setSource("all"); }} className="inline-flex h-11 items-center px-1 text-sm font-bold underline underline-offset-4 hover:text-primary">{t("showAll")}</button>}>
          {t("noMarketsText")}
        </EmptyState>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 sm:gap-4 xl:grid-cols-3">
          {shown.map((m) => <MarketCard key={m.id} market={m} now={now} />)}
        </div>
      )}
    </div>
  );
}

function Positions({ holdings, markets, goMarkets }: { holdings: Holding[]; markets: PredictMarket[]; goMarkets: () => void }) {
  const t = useTranslations("predict");
  const money = useMoney();
  const rows = holdings.flatMap((h) => {
    const m = markets.find((x) => x.id === h.marketId);
    return m ? [{ ...h, question: m.question }] : [];
  });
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
              <Link href={`/demo/predict/${r.marketId}`} className="tex-hover flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 transition-colors hover:bg-background/40">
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

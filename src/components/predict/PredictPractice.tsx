"use client";

import { Target, Wallet } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { EmptyState, Section } from "@/components/kit/kit";
import { Tabs } from "@/components/kit/Tabs";
import { Choice, SearchFilterBar } from "@/components/predict/PredictFilter";
import { EventCard } from "@/components/predict/EventCard";
import { MarketCard } from "@/components/predict/MarketCard";
import { usePredict, type Holding } from "@/components/predict/usePredict";
import { PredictSkeleton } from "@/components/skeletons";
import { useMoney } from "@/components/SettingsProvider";
import type { PredictMarket } from "@/lib/predict/markets.ts";
import { cn } from "@/lib/utils";
import { useRemembered } from "@/components/useRemembered";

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
  const money = useMoney();
  const [query, setQuery] = useState("");
  const [category, setCategory] = useRemembered<Category>("predict-demo-category", "all", CATEGORIES);
  const [sort, setSort] = useRemembered<Sort>("predict-demo-sort", "traded", SORTS);
  const [source, setSource] = useRemembered<Source>("predict-demo-source", "all", SOURCES);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = markets.filter((m) => (category === "all" || m.category === category) && (source === "all" || (source === "polymarket") === Boolean(m.source)) && (!q || [m.question, m.subject, m.group?.title ?? ""].some((x) => x.toLowerCase().includes(q))));
    // The names of one event share a card, as on the live screen.
    const groups = new Map<string, PredictMarket[]>();
    for (const m of list) groups.set(m.group?.id ?? m.id, [...(groups.get(m.group?.id ?? m.id) ?? []), m]);
    const total = (g: PredictMarket[]) => g.reduce((n, m) => n + m.volume, 0);
    const soonest = (g: PredictMarket[]) => Math.min(...g.map((m) => m.end));
    return [...groups.values()].sort((x, y) => (sort === "traded" ? total(y) - total(x) : soonest(x) - soonest(y)));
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
          {shown.map((g) =>
            g.length === 1 ? (
              <MarketCard key={g[0].id} market={g[0]} now={now} />
            ) : (
              <EventCard
                key={g[0].group!.id}
                title={g[0].group!.title}
                label={t(`cat_${g[0].category}`)}
                polymarket
                close={Math.min(...g.map((m) => m.end))}
                now={now}
                options={[...g].sort((x, y) => y.chance - x.chance).map((m) => ({ id: m.id, title: m.group!.option, yes: m.chance, href: `/demo/predict/${m.id}` }))}
                count={g.length}
                volumeText={t("liveVolume", { volume: money(g.reduce((n, m) => n + m.volume, 0), "USD") })}
              />
            ),
          )}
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
  if (rows.length === 0) {
    return (
      <EmptyState icon={Target} title={t("noPositions")} action={<button type="button" onClick={goMarkets} className="inline-flex h-11 items-center px-1 text-sm font-bold underline underline-offset-4 hover:text-primary">{t("browseMarkets")}</button>}>
        {t("noPositionsText")}
      </EmptyState>
    );
  }
  return (
    <Section icon={Wallet} title={t("positionsTitle")} info={t("positionsInfo")} action={<button type="button" onClick={goMarkets} className="cut-btn cut-btn-solid inline-flex h-10 items-center justify-center whitespace-nowrap px-4 text-sm font-bold">{t("positionOpen")}</button>}>
      <ul className="flex flex-col divide-y divide-border">
        {rows.map((r) => {
          const pnl = r.worth - r.cost;
          return (
            <li key={`${r.marketId}-${r.side}`} className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3">
              <div className="flex min-w-0 flex-1 basis-60 flex-col gap-1">
                <Link href={`/demo/predict/${r.marketId}`} className="text-sm font-bold text-pretty underline-offset-4 hover:text-primary hover:underline">{r.question}</Link>
                <p className="text-xs text-muted-foreground">
                  <span className={cn("font-bold", r.side === "yes" ? "text-primary" : "text-accent")}>{r.side === "yes" ? t("yes") : t("no")}</span> · {t("positionShares", { n: r.shares.toFixed(2), price: (r.shares > 0 ? (r.cost / r.shares) * 100 : 0).toFixed(1) })}
                </p>
              </div>
              <div className="flex flex-col items-end gap-0.5 tabular-nums">
                <span className="text-sm font-bold">{money(r.worth, "USD")}</span>
                <span className={cn("text-xs", pnl >= 0 ? "text-primary" : "text-destructive")}>{pnl >= 0 ? "+" : ""}{money(pnl, "USD")}</span>
              </div>
              <Link href={`/demo/predict/${r.marketId}`} className="cut-btn cut-btn-solid inline-flex h-10 min-w-24 items-center justify-center whitespace-nowrap px-4 text-sm font-bold">{t("positionSell")}</Link>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}

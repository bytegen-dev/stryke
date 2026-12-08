"use client";

import { Check, Coins, ListFilter, Search, Target, TrendingUp, Wallet } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { EmptyState, GainPill, Pill, Section, StatTile } from "@/components/kit/kit";
import { Tabs } from "@/components/kit/Tabs";
import { PredictGuide } from "@/components/predict/PredictGuide";
import { MarketCard } from "@/components/predict/MarketCard";
import { usePredict, type Holding } from "@/components/predict/usePredict";
import { PageHeader } from "@/components/shell/PageHeader";
import { PredictSkeleton } from "@/components/skeletons";
import { useMoney } from "@/components/SettingsProvider";
import { Input } from "@/components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { PredictMarket } from "@/lib/predict/markets.ts";

type View = "markets" | "positions";
type Category = "all" | PredictMarket["category"];
type Sort = "soon" | "traded";
const CATEGORIES: Category[] = ["all", "price", "solana", "defi"];
const SORTS: Sort[] = ["soon", "traded"];

/** The Predict screen: yes/no markets on crypto questions, and what the person holds in them. */
export function PredictScreen() {
  const t = useTranslations("predict");
  const nav = useTranslations("nav");
  const pages = useTranslations("pages");
  const [view, setView] = useState<View>("markets");
  const [guiding, setGuiding] = useState(false);
  // Only used once the positions are read (the skeleton shows until then), so the server's clock never reaches the page.
  const [now] = useState(() => Math.floor(Date.now() / 1000));
  const predict = usePredict(now);
  if (!predict.ready) return <PredictSkeleton />;
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={nav("predict")} guide={() => setGuiding(true)}>{pages("predictIntro")}</PageHeader>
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
      <PredictGuide open={guiding} setOpen={setGuiding} />
    </div>
  );
}

function Markets({ now, markets }: { now: number; markets: PredictMarket[] }) {
  const t = useTranslations("predict");
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<Category>("all");
  const [sort, setSort] = useState<Sort>("soon");
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = markets.filter((m) => (category === "all" || m.category === category) && (!q || m.question.toLowerCase().includes(q) || m.subject.toLowerCase().includes(q)));
    return sort === "traded" ? [...list].sort((x, y) => y.volume - x.volume) : list;
  }, [markets, query, category, sort]);
  const filters = (category !== "all" ? 1 : 0) + (sort !== "soon" ? 1 : 0);
  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-3">
        {/* The search box is a cut-corner card (top right and bottom left), like the Demo screen's search. */}
        <label className="group cut-card pulse-hover relative flex h-11 min-w-0 flex-1 items-center gap-2 pl-5 pr-4 text-sm text-muted-foreground transition-colors [--cut:11px] focus-within:text-foreground hover:text-foreground sm:max-w-md">
          <span className="sr-only">{t("searchLabel")}</span>
          <Search className="size-4 shrink-0 transition-colors group-hover:text-primary group-focus-within:text-primary" aria-hidden />
          <Input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("searchPlaceholder")} className="h-11 min-w-0 flex-1 rounded-none border-0 bg-transparent px-0 shadow-none focus-visible:ring-0" />
        </label>
        <Popover>
          <PopoverTrigger asChild>
            <button type="button" className="inline-flex h-11 shrink-0 items-center gap-2 border border-border px-3 text-sm font-bold transition-colors hover:border-primary/50 data-[state=open]:border-primary/50">
              <ListFilter className="size-4" aria-hidden />
              <span className="hidden sm:inline">{t("filter")}</span>
              {filters > 0 && <span className="border border-primary/50 bg-primary/10 px-1.5 text-[10px] tabular-nums text-primary">{filters}</span>}
              <span className="sr-only sm:hidden">{t("filter")}</span>
            </button>
          </PopoverTrigger>
          <PopoverContent align="end" className="w-[min(18rem,calc(100vw-2rem))] gap-3 rounded-none border border-border bg-popover p-3 ring-0">
            <Choice label={t("categoryLabel")} value={category} onChange={setCategory} options={CATEGORIES.map((c) => ({ value: c, label: t(`cat_${c}`) }))} />
            <Choice label={t("sortLabel")} value={sort} onChange={setSort} options={SORTS.map((x) => ({ value: x, label: t(`sort_${x}`) }))} />
            {filters > 0 && (
              <button type="button" onClick={() => { setCategory("all"); setSort("soon"); }} className="inline-flex h-9 items-center self-start px-1 text-sm font-bold underline underline-offset-4 hover:text-primary">
                {t("clearFilters")}
              </button>
            )}
          </PopoverContent>
        </Popover>
      </div>
      {shown.length === 0 ? (
        <EmptyState icon={Target} title={t("noMarkets")} action={<button type="button" onClick={() => { setQuery(""); setCategory("all"); }} className="inline-flex h-11 items-center px-1 text-sm font-bold underline underline-offset-4 hover:text-primary">{t("showAll")}</button>}>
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

/** One group of choices in the filter, one lit at a time. */
function Choice<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: { value: T; label: string }[] }) {
  return (
    <div role="group" aria-label={label} className="flex flex-col gap-1">
      <span className="px-1 text-xs font-bold text-muted-foreground">{label}</span>
      {options.map((o) => (
        <button key={o.value} type="button" onClick={() => onChange(o.value)} aria-pressed={value === o.value} className={cn("flex h-10 items-center justify-between px-2 text-sm font-bold transition-colors hover:bg-background/60", value === o.value ? "text-primary" : "text-foreground")}>
          {o.label}
          {value === o.value && <Check className="size-4" aria-hidden />}
        </button>
      ))}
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

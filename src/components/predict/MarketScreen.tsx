"use client";

import { ArrowLeft, Clock, Coins, ExternalLink, Percent, Users } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { PolymarketIcon } from "@/components/BrandIcons";
import { Segmented } from "@/components/CandleView";
import { MarkLoader } from "@/components/MarkLoader";
import { LineChart } from "@/components/LineChart";
import { EmptyState, Pill, Section, StatTile } from "@/components/kit/kit";
import { Tabs } from "@/components/kit/Tabs";
import { OddsBar } from "@/components/predict/OddsBar";
import { TradeBox } from "@/components/predict/TradeBox";
import { PredictSolNotice } from "@/components/predict/PredictSolNotice";
import { usePredict } from "@/components/predict/usePredict";
import { MarketSkeleton } from "@/components/skeletons";
import { useMoney } from "@/components/SettingsProvider";
import { useAgo } from "@/components/useAgo";
import { chanceHistory, stateOf, type PredictMarket } from "@/lib/predict/markets.ts";

type Range = "1d" | "1w" | "all";
type Tab = "about" | "position";

/** One market: the question, its chance over time, a box to trade it, and how it is decided. */
export function MarketScreen({ id }: { id: string }) {
  const t = useTranslations("predict");
  const money = useMoney();
  const ago = useAgo();
  // Only used once the positions are read (the skeleton shows until then), so the server's clock never reaches the page.
  const [now] = useState(() => Math.floor(Date.now() / 1000));
  const [range, setRange] = useState<Range>("all");
  const [tab, setTab] = useState<Tab>("about");
  const predict = usePredict(now);
  const market = predict.markets.find((m) => m.id === id) ?? null;
  const series = useMemo(() => {
    if (!market) return [];
    const all = chanceHistory(market, now);
    const from = range === "1d" ? now - 86_400 : range === "1w" ? now - 7 * 86_400 : 0;
    const cut = all.filter((p) => p.x >= from * 1000);
    return cut.length >= 2 ? cut : all.slice(-2);
  }, [market, now, range]);
  if (!predict.ready) return <MarketSkeleton />;
  if (!market) {
    return (
      <EmptyState icon={Percent} title={t("notFound")} action={<Link href="/demo?tab=predict" className="inline-flex h-11 items-center px-1 text-sm font-bold underline underline-offset-4 hover:text-primary">{t("allMarkets")}</Link>}>
        {t("notFoundText")}
      </EmptyState>
    );
  }
  const state = stateOf(market, now);
  const yes = Math.round(market.chance * 100);
  const mine = predict.holdings.filter((h) => h.marketId === market.id);
  return (
    <div className="flex flex-col gap-6">
      <Link href="/demo?tab=predict" className="inline-flex w-fit items-center gap-2 text-sm font-bold text-muted-foreground transition-colors hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> {t("allMarkets")}
      </Link>
      {market.chain && <PredictSolNotice />}
      {market.source && !market.chain && <OpenPool market={market} reload={predict.reload} />}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 border border-border bg-background/60 px-2 py-0.5 text-xs font-bold text-muted-foreground">
            {market.source && <PolymarketIcon className="size-3" />}
            {market.subject}
          </span>
          <Pill tone={state === "soon" ? "bad" : "muted"}>{state === "decided" || state === "closed" ? t(`state_${state}`) : t("endsIn", { time: ago.span(now, market.end) })}</Pill>
        </div>
        <h1 className="font-heading text-2xl font-medium leading-tight tracking-tight sm:text-3xl">{market.question}</h1>
        <div className="flex max-w-xl flex-col gap-2">
          <div className="flex items-baseline justify-between text-sm font-bold tabular-nums">
            <span className="text-primary">{t("yesChance", { pct: yes })}</span>
            <span className="text-accent">{t("noChance", { pct: 100 - yes })}</span>
          </div>
          <OddsBar chance={market.chance} />
          {market.source && market.chain && <p className="text-xs text-muted-foreground">{t("marketSays", { pct: Math.round(market.source.chance * 100) })}</p>}
        </div>
      </div>
      <div className="stagger-in grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
          <Section title={t("chartTitle")} info={t("chartInfo")} action={<Segmented label={t("rangeLabel")} value={range} onChange={setRange} options={[{ value: "1d", label: "1d" }, { value: "1w", label: "1w" }, { value: "all", label: t("rangeAll") }]} />}>
            <div className="p-2 sm:p-4">
              <LineChart series={[{ key: "yes", label: t("yes"), points: series, area: true }]} yFormat={(n) => `${Math.round(n)}%`} zeroBaseline={false} compact ariaLabel={t("chartAria", { question: market.question })} />
            </div>
          </Section>
          {/* On a phone the trade box comes right after the chart; on a wide screen it sits beside the chart and the details. */}
          <div className="self-start lg:col-start-2 lg:row-span-2 lg:row-start-1">
            <TradeBox market={market} now={now} predict={predict} />
          </div>
          <div className="flex min-w-0 flex-col gap-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <StatTile icon={Coins} label={t("tileVolume")} value={money(market.volume, "USD")} />
            {market.traders > 0 && <StatTile icon={Users} label={t("tileTraders")} value={String(market.traders)} />}
            <StatTile icon={Clock} label={t("tileEnds")} value={new Date(market.end * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" })} hint={t("endsUtc")} />
          </div>
          <div className="flex flex-col gap-4">
            <Tabs label={t("detailsLabel")} value={tab} onChange={setTab} tabs={[{ id: "about", label: t("tabAbout") }, { id: "position", label: t("tabYourPosition") }]} />
            {tab === "about" ? (
              <div className="flex flex-col gap-3 text-sm leading-relaxed">
                <p><span className="font-bold">{t("howDecided")}</span> {market.rules}</p>
                {market.source ? (
                  <a href={market.source.url} target="_blank" rel="noopener noreferrer" className="inline-flex w-fit items-center gap-1.5 font-bold text-primary underline underline-offset-4 hover:opacity-80">
                    {t("viewSource")} <ExternalLink className="size-3.5" aria-hidden /> <span className="sr-only">{t("newTab")}</span>
                  </a>
                ) : (
                  <p className="text-muted-foreground">{t("resolverNote")}</p>
                )}
              </div>
            ) : mine.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("noPositionHere")}</p>
            ) : (
              <ul className="flex flex-col divide-y divide-border border border-border">
                {mine.map((p) => (
                  <li key={p.side} className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm">
                    <Pill tone={p.side === "yes" ? "good" : "muted"}>{p.side === "yes" ? t("yes") : t("no")}</Pill>
                    <span className="text-muted-foreground">{t("positionLine", { shares: p.shares.toFixed(2), cost: money(p.cost, "USD") })}</span>
                    <span className="font-bold tabular-nums">{money(p.worth, "USD")}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          </div>
      </div>
    </div>
  );
}

/** A question from Polymarket that has no practice pool yet: one press opens it on the chain at Polymarket's odds, so trades settle on Solana's test network. Until then trades are kept in this browser. */
function OpenPool({ market, reload }: { market: PredictMarket; reload: () => Promise<void> }) {
  const t = useTranslations("predict");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const open = async () => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    try {
      const r = await fetch("/api/predict/open", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: market.id }) });
      if (!r.ok) throw new Error("no");
      await reload();
    } catch {
      setProblem(t("openFailed"));
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 border border-border bg-secondary p-3">
      <div className="grid size-8 shrink-0 place-items-center border border-border text-primary">
        <PolymarketIcon className="size-4" />
      </div>
      <div className="flex min-w-0 flex-1 basis-56 flex-col gap-1">
        <p className="text-sm text-pretty">{t("openText")}</p>
        {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
      </div>
      <button type="button" onClick={open} disabled={busy} className="cut-btn cut-btn-solid inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap px-4 text-sm font-bold">
        {busy && <MarkLoader className="size-4" />}
        {t("openAction")}
      </button>
    </div>
  );
}

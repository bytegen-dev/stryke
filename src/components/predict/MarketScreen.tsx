"use client";

import { ArrowLeft, Clock, Coins, ExternalLink, FlaskConical, Percent, TrendingUp, Users } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useState } from "react";
import { AGENT_EVENT } from "@/components/AgentChat";
import { BotIcon } from "@/components/kit/BotIcon";
import { PolymarketIcon } from "@/components/BrandIcons";
import { Segmented } from "@/components/CandleView";
import { MarkLoader } from "@/components/MarkLoader";
import { LineChart } from "@/components/LineChart";
import { EmptyState, GainPill, Pill, Section, StatTile } from "@/components/kit/kit";
import { PnlCardDialog, ShareButton } from "@/components/PnlCardDialog";
import { OtherOptions } from "@/components/predict/EventCard";
import { predictCard } from "@/components/predict/predictCard";
import { OddsBar } from "@/components/predict/OddsBar";
import { TradeBox } from "@/components/predict/TradeBox";
import { PredictSolNotice } from "@/components/predict/PredictSolNotice";
import { usePredict } from "@/components/predict/usePredict";
import { MarketSkeleton } from "@/components/skeletons";
import { useMoney, useSettings } from "@/components/SettingsProvider";
import { useAgo } from "@/components/useAgo";
import type { PnlCardData } from "@/lib/pnlCard.ts";
import { chanceHistory, stateOf, type PredictMarket } from "@/lib/predict/markets.ts";
import { useRemembered } from "@/components/useRemembered";

type Range = "1d" | "1w" | "all";

/** One market: the question, its chance over time, a box to trade it, and how it is decided. */
export function MarketScreen({ id }: { id: string }) {
  const t = useTranslations("predict");
  const tk = useTranslations("token");
  const money = useMoney();
  const { settings } = useSettings();
  const [card, setCard] = useState<PnlCardData | null>(null);
  const ago = useAgo();
  // Only used once the positions are read (the skeleton shows until then), so the server's clock never reaches the page.
  const [now] = useState(() => Math.floor(Date.now() / 1000));
  const [range, setRange] = useRemembered<Range>("predict-range", "all", ["1d", "1w", "all"]);
  const predict = usePredict(now);
  const market = predict.markets.find((m) => m.id === id) ?? null;
  // A question from Polymarket has a real history; one of Stryke's own has none, so it shows a made-up run that ends on today's chance.
  const real = Boolean(market?.source);
  const [past, setPast] = useState<{ x: number; y: number }[] | null>(null);
  useEffect(() => {
    if (!real) return;
    let alive = true;
    fetch(`/api/predict/history?id=${encodeURIComponent(id)}&range=${range}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { history: { t: number; p: number }[] } | null) => alive && setPast((j?.history ?? []).map((h) => ({ x: h.t * 1000, y: h.p * 100 }))))
      .catch(() => alive && setPast([]));
    return () => {
      alive = false;
    };
  }, [id, range, real]);
  const series = useMemo(() => {
    if (!market) return [];
    if (real && past && past.length >= 2) return past;
    const all = chanceHistory(market, now);
    const from = range === "1d" ? now - 86_400 : range === "1w" ? now - 7 * 86_400 : 0;
    const cut = all.filter((p) => p.x >= from * 1000);
    return cut.length >= 2 ? cut : all.slice(-2);
  }, [market, now, range, real, past]);
  if (!predict.ready) return <MarketSkeleton />;
  if (!market) {
    return (
      <EmptyState icon={Percent} title={t("notFound")} action={<Link href="/demo?tab=predict" className="inline-flex h-11 items-center px-1 text-sm font-bold underline underline-offset-4 hover:text-primary">{t("allMarkets")}</Link>}>
        {t("notFoundText")}
      </EmptyState>
    );
  }
  const others = predict.markets
    .filter((m) => m.group && m.group.id === market.group?.id && m.id !== market.id)
    .sort((a, b) => b.chance - a.chance)
    .map((m) => ({ id: m.id, title: m.group!.option, yes: m.chance, href: `/demo/predict/${m.id}` }));
  const state = stateOf(market, now);
  const yes = Math.round(market.chance * 100);
  const mine = predict.holdings.filter((h) => h.marketId === market.id);
  return (
    <div className="flex flex-col gap-6">
      <Link href="/demo?tab=predict" className="inline-flex w-fit items-center gap-2 text-sm font-bold text-muted-foreground transition-colors hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> {t("allMarkets")}
      </Link>
      {market.chain && <PredictSolNotice />}
      {market.source && !market.chain && !(predict.pusd && predict.pusd > 0) && <OpenPool market={market} reload={predict.reload} />}
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 border border-border bg-background/60 px-2 py-0.5 text-xs font-bold text-muted-foreground">
            {market.source && <PolymarketIcon className="size-3" />}
            {market.subject}
          </span>
          <Pill tone={state === "soon" ? "bad" : "muted"}>{state === "decided" || state === "closed" ? t(`state_${state}`) : t("endsIn", { time: ago.span(now, market.end) })}</Pill>
          <span className="inline-flex h-6 shrink-0 items-center gap-1.5 border border-primary/40 bg-primary/10 px-2 text-xs font-bold text-primary">
            <FlaskConical className="size-3.5" aria-hidden /> {t("demoLabel")}
          </span>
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
      <PnlCardDialog card={card} onClose={() => setCard(null)} />
      <div className="stagger-in grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
          <Section
            title={t("chartTitle")}
            icon={TrendingUp}
            info={t("chartInfo")}
            action={
              <button type="button" onClick={() => window.dispatchEvent(new CustomEvent(AGENT_EVENT, { detail: { ask: `Look at this prediction market for me: "${market.question}". How the chance has moved, what the odds say, how my position is doing if I hold one, and what is worth watching.` } }))} className="bot-hover inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-bold text-foreground underline-offset-4 transition-colors hover:text-primary hover:underline focus-visible:text-primary focus-visible:underline">
                <BotIcon className="size-4 shrink-0" /> {tk("askCotrader")}
              </button>
            }
          >
            <div className="flex flex-col gap-2 px-2 pb-2 pt-3 sm:px-4">
              <div className="px-2">
                <Segmented label={t("rangeLabel")} value={range} onChange={setRange} options={[{ value: "1d", label: "1d" }, { value: "1w", label: "1w" }, { value: "all", label: t("rangeAll") }]} />
              </div>
              <LineChart series={[{ key: "yes", label: t("yes"), points: series, area: true }]} yFormat={(n) => `${Math.round(n)}%`} zeroBaseline={false} compact ariaLabel={t("chartAria", { question: market.question })} />
            </div>
          </Section>
          {/* On a phone the trade box comes right after the chart; on a wide screen it sits beside the chart and the details. */}
          <div className="self-start lg:col-start-2 lg:row-span-2 lg:row-start-1">
            <div className="flex flex-col gap-6">
              {mine.length > 0 && (
                <Section title={t("tabYourPosition")}>
                  <ul className="flex flex-col divide-y divide-border">
                    {mine.map((p) => {
                      const gain = p.cost > 0 ? ((p.worth - p.cost) / p.cost) * 100 : null;
                      return (
                        <li key={p.side} className="flex flex-col gap-3 p-4">
                          <div className="flex items-center justify-between gap-3">
                            <span className="flex items-center gap-2">
                              <Pill tone={p.side === "yes" ? "good" : "muted"}>{p.side === "yes" ? t("yes") : t("no")}</Pill>
                              <GainPill pct={gain} />
                            </span>
                            <ShareButton disabled={!(p.cost > 0)} onClick={() => setCard(predictCard({ side: p.side, cost: p.cost, worth: p.worth, marketId: market.id }, market.question, settings.hideBalances))} />
                          </div>
                          <div className="flex items-end justify-between gap-3">
                            <div className="flex flex-col gap-0.5">
                              <span className="text-xs text-muted-foreground">{t("positionWorth")}</span>
                              <span className="font-heading text-2xl font-medium tabular-nums">{money(p.worth, "USD")}</span>
                            </div>
                            <span className="text-right text-xs text-muted-foreground">{t("positionLine", { shares: p.shares.toFixed(2), cost: money(p.cost, "USD") })}</span>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </Section>
              )}
              <TradeBox market={market} now={now} predict={predict} />
              {market.group && <OtherOptions title={market.group.title} options={others} count={others.length + 1} />}
            </div>
          </div>
          <div className="flex min-w-0 flex-col gap-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <StatTile icon={Coins} label={t("tileVolume")} value={money(market.volume, "USD")} />
            {market.traders > 0 && <StatTile icon={Users} label={t("tileTraders")} value={String(market.traders)} />}
            <StatTile icon={Clock} label={t("tileEnds")} value={new Date(market.end * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" })} hint={t("endsUtc")} />
          </div>
          <div className="flex flex-col gap-4">
            <div className="flex flex-col gap-3 text-sm leading-relaxed">
              <p><span className="font-bold">{t("howDecided")}</span> <Linked text={market.rules} /></p>
              {market.source ? (
                <a href={market.source.url} target="_blank" rel="noopener noreferrer" className="inline-flex w-fit items-center gap-1.5 font-bold text-primary underline underline-offset-4 hover:opacity-80">
                  {t("viewSource")} <ExternalLink className="size-3.5" aria-hidden /> <span className="sr-only">{t("newTab")}</span>
                </a>
              ) : (
                <p className="text-muted-foreground">{t("resolverNote")}</p>
              )}
            </div>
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

/** Text with its web addresses made into links that open in a new tab; a long address breaks instead of running off the screen. */
function Linked({ text }: { text: string }) {
  return (
    <>
      {text.split(/(https?:\/\/[^\s)]+)/).map((part, i) =>
        i % 2 ? (
          <a key={i} href={part} target="_blank" rel="noopener noreferrer" className="break-all font-bold text-primary underline underline-offset-4 hover:opacity-80">
            {part}
          </a>
        ) : (
          part
        ),
      )}
    </>
  );
}

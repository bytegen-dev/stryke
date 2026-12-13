"use client";

import { ArrowLeft, Clock, Coins, Percent, TrendingUp } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useState } from "react";
import { AGENT_EVENT } from "@/components/AgentChat";
import { PolymarketIcon } from "@/components/BrandIcons";
import { Segmented } from "@/components/CandleView";
import { BotIcon } from "@/components/kit/BotIcon";
import { EmptyState, GainPill, Pill, Section, StatTile } from "@/components/kit/kit";
import { LineChart } from "@/components/LineChart";
import { OtherOptions, type Option } from "@/components/predict/EventCard";
import { LiveTradeDialog } from "@/components/predict/LiveTradeDialog";
import { OddsBar } from "@/components/predict/OddsBar";
import { predictCard } from "@/components/predict/predictCard";
import { useJupiterWallet } from "@/components/perps/useJupiterWallet";
import { PnlCardDialog, ShareButton } from "@/components/PnlCardDialog";
import { useJson } from "@/components/research/useJson";
import { MarketSkeleton } from "@/components/skeletons";
import { useMoney, useSettings } from "@/components/SettingsProvider";
import { useAgo } from "@/components/useAgo";
import type { PnlCardData } from "@/lib/pnlCard.ts";
import type { LiveMarket, LiveMarketDetail, LivePosition } from "@/lib/predict/live.ts";
import { useRemembered } from "@/components/useRemembered";

type Range = "1d" | "1w" | "all";
type Side = "yes" | "no";

/** One live market on its own page: its question and odds, the chance over time, what the person holds in it, a way to buy YES or NO, and how it is decided. */
export function LiveMarketScreen({ id }: { id: string }) {
  const t = useTranslations("predict");
  const tk = useTranslations("token");
  const money = useMoney();
  const ago = useAgo();
  const { settings } = useSettings();
  const { address } = useJupiterWallet();
  const [now] = useState(() => Math.floor(Date.now() / 1000));
  const [range, setRange] = useRemembered<Range>("predict-range", "all", ["1d", "1w", "all"]);
  const [detail, setDetail] = useState<LiveMarketDetail | null | "failed">(null);
  const [mine, setMine] = useState<LivePosition[]>([]);
  const [trade, setTrade] = useState<Side | null>(null);
  const [card, setCard] = useState<PnlCardData | null>(null);

  useEffect(() => {
    let alive = true;
    const load = async () => {
      try {
        const r = await fetch(`/api/predict/live/market?id=${encodeURIComponent(id)}&range=${range}`, { cache: "no-store" });
        if (!r.ok) throw new Error("no");
        const j = (await r.json()) as { detail: LiveMarketDetail };
        if (alive) setDetail(j.detail);
      } catch {
        if (alive) setDetail((was) => (was && was !== "failed" ? was : "failed"));
      }
    };
    void load();
    const timer = window.setInterval(() => document.visibilityState === "visible" && void load(), 60_000);
    return () => {
      alive = false;
      window.clearInterval(timer);
    };
  }, [id, range]);

  const loadMine = useCallback(async () => {
    if (!address) return;
    try {
      const r = await fetch(`/api/predict/live/positions?wallet=${address}`, { cache: "no-store" });
      if (r.ok) setMine(((await r.json()) as { positions: LivePosition[] }).positions.filter((p) => p.marketId === id));
    } catch {
      /* keep what is shown */
    }
  }, [address, id]);
  useEffect(() => {
    const first = setTimeout(() => void loadMine(), 0);
    return () => clearTimeout(first);
  }, [loadMine]);

  const series = useMemo(() => (detail && detail !== "failed" ? detail.history.map((h) => ({ x: h.t * 1000, y: h.p * 100 })) : []), [detail]);

  const eventId = detail && detail !== "failed" ? detail.event.id : null;
  const [siblings] = useJson<{ markets: LiveMarket[] }>(eventId && eventId !== id ? `/api/predict/live?event=${encodeURIComponent(eventId)}` : null);
  const others: Option[] = siblings.state === "ready" ? siblings.data.markets.filter((m) => m.id !== id).map((m) => ({ id: m.id, title: m.title, yes: m.yes, href: `/predict/market/${encodeURIComponent(m.id)}` })) : [];

  if (detail === null) return <MarketSkeleton />;
  if (detail === "failed") {
    return (
      <EmptyState icon={Percent} title={t("notFound")} action={<Link href="/predict" className="inline-flex h-11 items-center px-1 text-sm font-bold underline underline-offset-4 hover:text-primary">{t("allMarkets")}</Link>}>
        {t("notFoundText")}
      </EmptyState>
    );
  }
  const { event, market } = detail;
  const yes = Math.round(market.yes * 100);
  const question = market.title && market.title !== event.title ? `${event.title}: ${market.title}` : event.title;
  const sideName = (s: Side) => (s === "yes" ? t("yes") : t("no"));
  return (
    <div className="flex flex-col gap-6">
      <Link href="/predict" className="inline-flex w-fit items-center gap-2 text-sm font-bold text-muted-foreground transition-colors hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> {t("allMarkets")}
      </Link>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 border border-border bg-background/60 px-2 py-0.5 text-xs font-bold text-muted-foreground">
            {event.provider === "polymarket" && <PolymarketIcon className="size-3" />}
            {event.category}
          </span>
          {detail.close > 0 && <Pill tone="muted">{detail.open ? t("endsIn", { time: ago.span(now, detail.close) }) : t("state_closed")}</Pill>}
        </div>
        <h1 className="font-heading text-2xl font-medium leading-tight tracking-tight sm:text-3xl">{question}</h1>
        <div className="flex max-w-xl flex-col gap-2">
          <div className="flex items-baseline justify-between text-sm font-bold tabular-nums">
            <span className="text-primary">{t("yesChance", { pct: yes })}</span>
            <span className="text-accent">{t("noChance", { pct: 100 - yes })}</span>
          </div>
          <OddsBar chance={market.yes} />
        </div>
      </div>
      <PnlCardDialog card={card} onClose={() => setCard(null)} />
      <div className="stagger-in grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,22rem)]">
        <Section
          title={t("chartTitle")}
          icon={TrendingUp}
          info={t("chartInfo")}
          action={
            <button type="button" onClick={() => window.dispatchEvent(new CustomEvent(AGENT_EVENT, { detail: { ask: `Look at this prediction market for me: "${question}". How the chance has moved, what the odds say, how my position is doing if I hold one, and what is worth watching.` } }))} className="bot-hover inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-bold text-foreground underline-offset-4 transition-colors hover:text-primary hover:underline focus-visible:text-primary focus-visible:underline">
              <BotIcon className="size-4 shrink-0" /> {tk("askCotrader")}
            </button>
          }
        >
          <div className="flex flex-col gap-2 px-2 pb-2 pt-3 sm:px-4">
            <div className="px-2">
              <Segmented label={t("rangeLabel")} value={range} onChange={setRange} options={[{ value: "1d", label: "1d" }, { value: "1w", label: "1w" }, { value: "all", label: t("rangeAll") }]} />
            </div>
            {series.length >= 2 ? <LineChart series={[{ key: "yes", label: t("yes"), points: series, area: true }]} yFormat={(n) => `${Math.round(n)}%`} zeroBaseline={false} compact ariaLabel={t("chartAria", { question })} /> : <p className="px-2 py-10 text-center text-sm text-muted-foreground text-pretty">{t("noHistory")}</p>}
          </div>
        </Section>
        <div className="self-start lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <div className="flex flex-col gap-6">
            {mine.length > 0 && (
              <Section title={t("tabYourPosition")}>
                <ul className="flex flex-col divide-y divide-border">
                  {mine.map((p) => {
                    const cost = p.value - p.pnl;
                    return (
                      <li key={p.id} className="flex flex-col gap-3 p-4">
                        <div className="flex items-center justify-between gap-3">
                          <span className="flex items-center gap-2">
                            <Pill tone={p.isYes ? "good" : "muted"}>{sideName(p.isYes ? "yes" : "no")}</Pill>
                            <GainPill pct={cost > 0 ? (p.pnl / cost) * 100 : null} />
                          </span>
                          <ShareButton disabled={!(cost > 0)} onClick={() => setCard(predictCard({ side: p.isYes ? "yes" : "no", cost, worth: p.value, marketId: p.marketId }, question, settings.hideBalances))} />
                        </div>
                        <div className="flex items-end justify-between gap-3">
                          <div className="flex flex-col gap-0.5">
                            <span className="text-xs text-muted-foreground">{t("positionWorth")}</span>
                            <span className="font-heading text-2xl font-medium tabular-nums">{money(p.claimable ? p.payout || p.value : p.value, "USD")}</span>
                          </div>
                          <span className="text-right text-xs text-muted-foreground">{t("positionShares", { n: p.contracts.toFixed(2), price: (p.avg * 100).toFixed(1) })}</span>
                        </div>
                      </li>
                    );
                  })}
                </ul>
                <p className="border-t border-border px-4 py-3 text-xs text-muted-foreground"><Link href="/predict" className="font-bold text-foreground underline underline-offset-4 hover:text-primary">{t("tabPositions")}</Link></p>
              </Section>
            )}
            <Section title={t("tradeTitle")} info={t("tradeInfo")}>
              <div className="flex flex-col gap-3 p-4">
                <div className="grid grid-cols-2 gap-2">
                  {(["yes", "no"] as const).map((s) => (
                    <button key={s} type="button" disabled={!detail.open} onClick={() => setTrade(s)} className={`flex h-14 flex-col items-start justify-center border px-3 text-left transition-colors disabled:opacity-50 ${s === "yes" ? "border-primary/50 text-primary hover:bg-primary/10" : "border-accent/50 text-accent hover:bg-accent/10"}`}>
                      <span className="text-sm font-bold">{t("buyAction", { side: sideName(s) })}</span>
                      <span className="text-xs tabular-nums">{((s === "yes" ? market.yes : market.no) * 100).toFixed(1)}¢</span>
                    </button>
                  ))}
                </div>
                {!detail.open && <p className="text-xs text-muted-foreground">{t("marketClosed")}</p>}
              </div>
            </Section>
            <OtherOptions title={event.title} options={others} count={others.length + 1} />
          </div>
        </div>
        <div className="flex min-w-0 flex-col gap-6">
          <div className="grid gap-4 sm:grid-cols-2">
            <StatTile icon={Coins} label={t("tileVolume")} value={money(market.volume, "USD")} />
            {detail.close > 0 && <StatTile icon={Clock} label={t("tileEnds")} value={new Date(detail.close * 1000).toLocaleDateString(undefined, { day: "numeric", month: "short", timeZone: "UTC" })} hint={t("endsUtc")} />}
          </div>
          {detail.rules && (
            <p className="whitespace-pre-line text-sm leading-relaxed text-pretty">
              <span className="font-bold">{t("howDecided")}</span> {detail.rules}
            </p>
          )}
        </div>
      </div>
      {trade && <LiveTradeDialog open onClose={() => setTrade(null)} event={event} market={market} initial={{ side: trade, amount: 0 }} onPlaced={() => setTimeout(() => void loadMine(), 4000)} />}
    </div>
  );
}

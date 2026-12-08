"use client";

import { CandlestickSeries, ColorType, createChart, createSeriesMarkers, type IChartApi, type UTCTimestamp } from "lightweight-charts";
import { TrendingUp } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { AGENT_EVENT } from "@/components/AgentChat";
import { BotIcon } from "@/components/kit/BotIcon";
import { Section } from "@/components/kit/kit";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import type { PerpMarket } from "@/lib/perps/markets.ts";
import { tradeMarkers } from "@/lib/perps/tradeMarkers.ts";
import { tradingViewSymbol, tradingViewUrl } from "@/lib/perps/tradingView.ts";
import { bareName } from "@/lib/perps/venueNames.ts";
import { RANGES, type Candle, type Range } from "@/lib/tokens/chart.ts";

const UP = "#3ddc97";
const DOWN = "#f0616d";

/**
 * A perps market's candlestick chart from Hyperliquid's candles, which can be zoomed and dragged, with a square on the candle of each of the trader's own buys (green, under it)
 * and sells (red, over it). When the candles can't be read it falls back to TradingView's embedded chart (which takes nothing from us).
 */
export function PerpChart({ market, open, closed }: { market: PerpMarket; /** The trader's open positions on this market. */ open: { side: "long" | "short"; openedAt: number }[]; /** Their finished trades on it. */ closed: { side: "long" | "short"; openedAt: number; closedAt: number }[] }) {
  const t = useTranslations("perps");
  const c = useTranslations("common");
  const tk = useTranslations("token");
  const [range, setRange] = useState<Range>("1D");
  const [points, setPoints] = useState<Candle[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [theme, setTheme] = useState<"light" | "dark">("dark");
  const host = useRef<HTMLDivElement>(null);
  const [loaded, setLoaded] = useState(false);
  // The squares are kept under one key, so the chart is drawn again only when they change: a new list each time the account is read must not reset what the person zoomed to.
  const fillList = points ? tradeMarkers(open, closed, points.map((p) => p.x)) : [];
  const fillKey = fillList.map((f) => `${f.time}${f.side}`).join(",");
  const fills = useMemo(() => fillList, [fillKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // Likewise the price's decimals, not the price: it changes every few seconds.
  const small = market.markPx < 1;

  useEffect(() => {
    const id = setTimeout(() => setTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark"), 0);
    return () => clearTimeout(id);
  }, []);

  useEffect(() => {
    let alive = true;
    fetch(`/api/perps/markets/${encodeURIComponent(bareName(market.name))}/chart?range=${range}`, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j: { points: Candle[] }) => {
        if (!alive) return;
        setFailed(j.points.length < 2);
        setPoints(j.points);
      })
      .catch(() => alive && setFailed(true));
    return () => {
      alive = false;
    };
  }, [market.name, range]);

  useEffect(() => {
    const el = host.current;
    if (!el || !points || failed) return;
    const light = theme === "light";
    const chart: IChartApi = createChart(el, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: light ? "#3a4a46" : "#9fb3ad", fontFamily: "JetBrains Mono, monospace", attributionLogo: false },
      grid: { vertLines: { visible: false }, horzLines: { color: light ? "#0001" : "#ffffff0d" } },
      rightPriceScale: { borderVisible: false },
      timeScale: { borderVisible: false, timeVisible: range === "1D" || range === "7D" },
      crosshair: { mode: 0 },
    });
    const series = chart.addSeries(CandlestickSeries, { upColor: UP, downColor: DOWN, borderVisible: false, wickUpColor: UP, wickDownColor: DOWN, priceFormat: { type: "price", precision: small ? 5 : 2, minMove: small ? 0.00001 : 0.01 } });
    series.setData(points.map((p) => ({ time: Math.floor(p.x / 1000) as UTCTimestamp, open: p.o, high: p.h, low: p.l, close: p.y })));
    createSeriesMarkers(
      series,
      fills.map((f) => ({ time: f.time as UTCTimestamp, position: f.side === "buy" ? ("belowBar" as const) : ("aboveBar" as const), color: f.side === "buy" ? UP : DOWN, shape: "square" as const, size: 1 })),
    );
    chart.timeScale().fitContent();
    return () => chart.remove();
  }, [points, failed, theme, range, fills, small]);

  const symbol = tradingViewSymbol(market);
  return (
    <Section
      title={c("price")}
      icon={TrendingUp}
      action={
        <button type="button" onClick={() => window.dispatchEvent(new CustomEvent(AGENT_EVENT, { detail: { ask: `Look at the ${market.symbol} perps market for me: how the price has moved, what funding and open interest say, how my position is doing if I hold one, and what is worth watching.` } }))} className="bot-hover inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-bold text-foreground underline-offset-4 transition-colors hover:text-primary hover:underline focus-visible:text-primary focus-visible:underline">
          <BotIcon className="size-4 shrink-0" /> {tk("askCotrader")}
        </button>
      }
    >
      {failed ? (
        <div className="relative h-[28rem] w-full">
          {!loaded && <Skeleton className="absolute inset-0 h-full w-full" role="status" aria-label={t("loadingChart")} />}
          <iframe key={`${symbol}-${theme}`} src={tradingViewUrl(symbol, theme)} title={t("chartTitle", { symbol: market.symbol })} loading="lazy" referrerPolicy="no-referrer" onLoad={() => setLoaded(true)} className="size-full border-0" />
        </div>
      ) : (
        <div className="flex flex-col gap-2 px-2 pb-2 pt-3">
          <div className="flex items-center justify-between gap-3 px-2">
            <div className="flex gap-1" role="group" aria-label={c("price")}>
              {RANGES.map((r) => (
                <button key={r} type="button" onClick={() => setRange(r)} aria-pressed={range === r} className={cn("h-8 px-3 text-xs font-bold transition-colors", range === r ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground")}>
                  {r}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-3 text-xs text-muted-foreground">
              {fills.some((x) => x.side === "buy") && <span className="inline-flex items-center gap-1.5"><span className="size-2.5" style={{ background: UP }} aria-hidden />{t("fillBuy")}</span>}
              {fills.some((x) => x.side === "sell") && <span className="inline-flex items-center gap-1.5"><span className="size-2.5" style={{ background: DOWN }} aria-hidden />{t("fillSell")}</span>}
            </div>
          </div>
          <div className="relative h-[26rem] w-full">
            {!points && <Skeleton className="absolute inset-0 h-full w-full" role="status" aria-label={t("loadingChart")} />}
            <div ref={host} className="size-full" />
          </div>
        </div>
      )}
    </Section>
  );
}

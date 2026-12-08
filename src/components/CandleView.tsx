"use client";

import { CandlestickSeries, ColorType, createChart, createSeriesMarkers, type IChartApi, type ISeriesApi, type ISeriesMarkersPluginApi, type Time, type UTCTimestamp } from "lightweight-charts";
import { useTranslations } from "next-intl";
import { useEffect, useMemo, useRef, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { tradeMarkers, type FillMarker } from "@/lib/perps/tradeMarkers.ts";
import { RANGES, type Candle, type Range } from "@/lib/tokens/chart.ts";
import { cn } from "@/lib/utils";

const UP = "#3ddc97";
const DOWN = "#f0616d";
/** The most candles kept while the chart is dragged back. */
const MAX_CANDLES = 6000;

/** The app's light or dark theme, read once the page is in the browser. */
export function useChartTheme(): "light" | "dark" {
  const [theme, setTheme] = useState<"light" | "dark">("dark");
  useEffect(() => {
    const id = setTimeout(() => setTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark"), 0);
    return () => clearTimeout(id);
  }, []);
  return theme;
}

/** How many decimals a price is drawn with: two from a dollar up, else enough for four significant digits. */
const markerList = (fills: FillMarker[]) => fills.map((f) => ({ time: f.time as UTCTimestamp, position: f.side === "buy" ? ("belowBar" as const) : ("aboveBar" as const), color: f.side === "buy" ? UP : DOWN, shape: "square" as const, size: 2 }));

const decimalsFor = (mag: number) => (mag >= 0 ? 2 : Math.min(12, 3 - mag));

/**
 * A price's candlestick chart with its range buttons, for a perps market or a token: it can be zoomed and dragged, and a square sits on the candle of each of the trader's own
 * buys (green, under it) and sells (red, over it). `url` is asked for each range and answers `{ points: Candle[] }`. When there are no candles to draw, `onFail` is called and
 * the caller shows something else. `price` only sets how many decimals are drawn.
 */
export function CandleView({ url, price, open, closed, onFail }: { url: (range: Range) => string; price: number; /** The trader's open positions here. */ open: { side: "long" | "short"; openedAt: number }[]; /** Their finished trades here. */ closed: { side: "long" | "short"; openedAt: number; closedAt: number }[]; onFail: () => void }) {
  const t = useTranslations("perps");
  const c = useTranslations("common");
  const theme = useChartTheme();
  const [range, setRange] = useState<Range>("1D");
  // The candles read, with the address they were read for, so a range just switched to never shows the last range's.
  const [loaded, setLoaded] = useState<{ link: string; list: Candle[] } | null>(null);
  const link = url(range);
  const points = loaded?.link === link ? loaded.list : null;
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const chart = useRef<{ api: IChartApi; series: ISeriesApi<"Candlestick">; markers: ISeriesMarkersPluginApi<Time>; fitted: boolean } | null>(null);
  // Dragging back past the oldest candle asks for the ones before it, until there are none.
  const older = useRef({ loading: false, done: false, armed: false });
  const latest = useRef<Candle[] | null>(null);
  const latestFills = useRef<FillMarker[]>([]);
  // The squares are kept under one key, so the chart is drawn again only when they change: a new list each time an account is read must not reset what the person zoomed to.
  const fillList = points ? tradeMarkers(open, closed, points.map((p) => p.x)) : [];
  const fillKey = fillList.map((f) => `${f.time}${f.side}`).join(",");
  const fills = useMemo(() => fillList, [fillKey]); // eslint-disable-line react-hooks/exhaustive-deps
  // Likewise the price's size, not the price: it changes every few seconds.
  const mag = price > 0 ? Math.floor(Math.log10(price)) : 0;

  /** Puts the candles on the chart. The first ones fill it; older ones added after keep the view where the person has dragged it. */
  const paint = (on: NonNullable<typeof chart.current>, list: Candle[]) => {
    on.series.setData(list.map((p) => ({ time: Math.floor(p.x / 1000) as UTCTimestamp, open: p.o, high: p.h, low: p.l, close: p.y })));
    if (!on.fitted) {
      on.fitted = true;
      on.api.timeScale().fitContent();
      // Dragging asks for older candles only once the chart has settled on its first view.
      setTimeout(() => (older.current.armed = true), 400);
    }
  };

  useEffect(() => {
    latest.current = points;
    latestFills.current = fills;
  });

  // A range, read from the start: the newest candles.
  useEffect(() => {
    let alive = true;
    older.current = { loading: false, done: false, armed: false };
    fetch(link, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j: { points: Candle[] }) => {
        if (!alive) return;
        if (j.points.length < 2) onFail();
        else setLoaded({ link, list: j.points });
      })
      .catch(() => alive && onFail());
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `onFail` is only called, and a new one each render must not read the candles again
  }, [link]);

  // The chart itself, made again only for another range, theme or size of price. Candles and squares are put on it below, so adding older ones keeps the view where it is.
  useEffect(() => {
    if (!host) return;
    const light = theme === "light";
    const decimals = decimalsFor(mag);
    const api: IChartApi = createChart(host, {
      autoSize: true,
      layout: { background: { type: ColorType.Solid, color: "transparent" }, textColor: light ? "#3a4a46" : "#9fb3ad", fontFamily: "JetBrains Mono, monospace", attributionLogo: false },
      grid: { vertLines: { visible: false }, horzLines: { color: light ? "#0001" : "#ffffff0d" } },
      rightPriceScale: { borderVisible: false },
      timeScale: { borderVisible: false, timeVisible: range === "1D" || range === "7D" },
      crosshair: { mode: 0 },
    });
    const series = api.addSeries(CandlestickSeries, {
      upColor: UP,
      downColor: DOWN,
      borderVisible: false,
      wickUpColor: UP,
      wickDownColor: DOWN,
      priceFormat: { type: "custom", formatter: (p: number) => p.toFixed(decimals), minMove: 10 ** -decimals },
    });
    chart.current = { api, series, markers: createSeriesMarkers(series, []), fitted: false };
    api.timeScale().subscribeVisibleLogicalRangeChange((r) => {
      const state = older.current;
      const oldest = latest.current?.[0];
      if (!r || r.from > 20 || !state.armed || state.loading || state.done || !oldest || latest.current!.length > MAX_CANDLES) return;
      state.loading = true;
      fetch(`${link}&before=${oldest.x}`, { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : Promise.reject()))
        .then((j: { points: Candle[] }) => {
          const fresh = j.points.filter((p) => p.x < oldest.x);
          if (fresh.length === 0) state.done = true;
          else setLoaded((cur) => (cur && cur.link === link && cur.list[0].x === oldest.x ? { link, list: [...fresh, ...cur.list] } : cur));
        })
        .catch(() => {
          state.done = true;
        })
        .finally(() => {
          state.loading = false;
        });
    });
    // A chart made again (another range, theme or size of price) gets what has been read at once.
    if (latest.current) paint(chart.current, latest.current);
    chart.current.markers.setMarkers(markerList(latestFills.current));
    return () => {
      chart.current = null;
      api.remove();
    };
  }, [host, theme, range, mag, link]);

  useEffect(() => {
    if (chart.current && points) paint(chart.current, points);
  }, [points]);

  useEffect(() => {
    chart.current?.markers.setMarkers(markerList(fills));
  }, [fills]);

  return (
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
        <div ref={setHost} className="size-full" />
      </div>
    </div>
  );
}

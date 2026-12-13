"use client";

import { CandlestickSeries, ColorType, createChart, LineStyle, type IChartApi, type IPriceLine, type ISeriesApi, type UTCTimestamp } from "lightweight-charts";
import { Minus, Plus } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { ChartLoading } from "@/components/skeletons";
import { BUY, FillsPrimitive, SELL } from "@/components/fillsPrimitive";
import type { TradeLines } from "@/lib/tradeLines.ts";
import { tradeMarkers, type Closed, type FillMarker, type Opened } from "@/lib/perps/tradeMarkers.ts";
import { fmtCompactUsd } from "@/lib/tokens/format.ts";
import { RANGES, type Candle, type Range } from "@/lib/tokens/chart.ts";
import { cn } from "@/lib/utils";
import { useRemembered } from "@/components/useRemembered";

const UP = "#3ddc97";
const DOWN = "#f0616d";
/** The colours of the average entry and exit lines. */
const ENTRY = "#5ab0ff";
const EXIT = "#f5b942";
/** The liquidation line is the loss colour, dotted. */
const LIQ = DOWN;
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

/** The small square a buy (green, plus) or a sell (red, minus) is drawn as, for the legend and the tooltip. */
/** A row of choices joined in one box, one of them chosen. Each keeps to one line, so a long word in another language widens the box rather than wrapping. */
export function Segmented<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: { value: T; label: string; Icon?: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }> }[] }) {
  return (
    <div className="inline-flex border border-border" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" onClick={() => onChange(o.value)} aria-pressed={value === o.value} className={cn("h-8 whitespace-nowrap px-3 text-xs font-bold transition-colors", value === o.value ? "bg-primary/15 text-primary" : "text-muted-foreground hover:text-foreground")}>
          {o.Icon && <o.Icon className="mr-1.5 inline size-3.5 align-[-0.15em]" aria-hidden />}
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** One entry of the legend: what a line or square on the chart is. */
function LegendItem({ swatch, label }: { swatch: ReactNode; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className="inline-flex shrink-0 items-center" aria-hidden>{swatch}</span>
      {label}
    </span>
  );
}

function FillMark({ side }: { side: "buy" | "sell" }) {
  const Icon = side === "buy" ? Plus : Minus;
  return (
    <span className="grid size-4 shrink-0 place-items-center text-[#0b0f10]" style={{ background: side === "buy" ? BUY : SELL }} aria-hidden>
      <Icon className="size-3" strokeWidth={3} />
    </span>
  );
}

/** Draws the two average lines on a chart (taking away the ones drawn before), each at its price times `k`. */
function drawLines(on: { series: ISeriesApi<"Candlestick">; lines: IPriceLine[] } | null, lines: TradeLines | undefined, k: number, entryTitle: string, exitTitle: string, liqTitle: string) {
  if (!on) return;
  on.lines.forEach((l) => on.series.removePriceLine(l));
  on.lines = [];
  const add = (price: number | null | undefined, color: string, title: string, style = LineStyle.Dashed) => {
    if (price && price > 0) on.lines.push(on.series.createPriceLine({ price: price * k, color, lineWidth: 1, lineStyle: style, axisLabelVisible: true, title }));
  };
  add(lines?.entry, ENTRY, entryTitle);
  add(lines?.exit, EXIT, exitTitle);
  add(lines?.liq, LIQ, liqTitle, LineStyle.Dotted);
}

/** How many decimals a price is drawn with: two from a dollar up, else enough for four significant digits. */
const decimalsFor = (mag: number) => (mag >= 0 ? 2 : Math.min(12, 3 - mag));

/**
 * A price's candlestick chart with its range buttons, for a perps market or a token: it can be zoomed and dragged, and a square sits on the candle of each of the trader's own
 * buys (green, under it) and sells (red, over it). `url` is asked for each range and answers `{ points: Candle[] }`. When there are no candles to draw, `onFail` is called and
 * the caller shows something else. `price` only sets how many decimals are drawn. `lines` are the average entry and exit of the latest trade, drawn across the chart. With a
 * `supply` (the token's coins), a switch turns the chart from the price to the market cap: every candle, square and line is that many times its price.
 */
export function CandleView({ url, price, open, closed, lines, supply, onFail }: { url: (range: Range) => string; price: number; /** The trader's open positions here. */ open: Opened[]; /** Their finished trades here. */ closed: Closed[]; lines?: TradeLines; /** How many coins the token has, which turns its price into its market cap. */ supply?: number | null; onFail: () => void }) {
  const t = useTranslations("perps");
  const c = useTranslations("common");
  const theme = useChartTheme();
  const [range, setRange] = useState<Range>("1D");
  const [view, setView] = useRemembered<"price" | "mcap">("chart-view", "price", ["price", "mcap"]);
  /** What each price is multiplied by: the supply when the market cap is shown, else nothing. */
  const k = view === "mcap" && supply && supply > 0 ? supply : 1;
  const mcap = k !== 1;
  // The candles read, with the address they were read for, so a range just switched to never shows the last range's.
  const [loaded, setLoaded] = useState<{ link: string; list: Candle[] } | null>(null);
  const link = url(range);
  const points = loaded?.link === link ? loaded.list : null;
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const chart = useRef<{ api: IChartApi; series: ISeriesApi<"Candlestick">; fills: FillsPrimitive; lines: IPriceLine[]; fitted: boolean } | null>(null);
  const locale = useLocale();
  /** The fill the pointer is on, with where, for its tooltip. */
  const [tip, setTip] = useState<{ x: number; y: number; fill: FillMarker } | null>(null);
  // Dragging back past the oldest candle asks for the ones before it, until there are none.
  const older = useRef({ loading: false, done: false, armed: false });
  const latest = useRef<Candle[] | null>(null);
  const latestFills = useRef<FillMarker[]>([]);
  const latestCloses = useRef<Map<number, number>>(new Map());
  const latestLines = useRef<{ lines: TradeLines | undefined; k: number }>({ lines, k });
  // The squares are kept under one key, so the chart is drawn again only when they change: a new list each time an account is read must not reset what the person zoomed to.
  const fillList = points ? tradeMarkers(open, closed, points.map((p) => p.x)) : [];
  const fillKey = fillList.map((f) => `${f.time}:${f.at}:${f.side}:${f.price}:${f.rows.map((r) => r.value).join("|")}`).join(",");
  const fills = useMemo(() => fillList, [fillKey]); // eslint-disable-line react-hooks/exhaustive-deps
  const closes = useMemo(() => new Map((points ?? []).map((p) => [Math.floor(p.x / 1000), p.y * k])), [points, k]);
  // The squares at the market cap or the price, as chosen.
  const shown = useMemo(() => fills.map((f) => (f.price === null ? f : { ...f, price: f.price * k })), [fills, k]);
  const lineKey = `${lines?.entry ?? ""}:${lines?.exit ?? ""}:${lines?.liq ?? ""}`;
  // Likewise the price's size, not the price: it changes every few seconds.
  const mag = price > 0 ? Math.floor(Math.log10(price)) : 0;

  /** Puts the candles on the chart. The first ones fill it; older ones added after keep the view where the person has dragged it. */
  const paint = (on: NonNullable<typeof chart.current>, list: Candle[]) => {
    on.series.setData(list.map((p) => ({ time: Math.floor(p.x / 1000) as UTCTimestamp, open: p.o * k, high: p.h * k, low: p.l * k, close: p.y * k })));
    if (!on.fitted) {
      on.fitted = true;
      on.api.timeScale().fitContent();
      // Dragging asks for older candles only once the chart has settled on its first view.
      setTimeout(() => (older.current.armed = true), 400);
    }
  };

  useEffect(() => {
    latest.current = points;
    latestFills.current = shown;
    latestCloses.current = closes;
    latestLines.current = { lines, k };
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
      priceFormat: mcap ? { type: "custom", formatter: (p: number) => fmtCompactUsd(p), minMove: 1 } : { type: "custom", formatter: (p: number) => p.toFixed(decimals), minMove: 10 ** -decimals },
    });
    const fillsLayer = new FillsPrimitive();
    series.attachPrimitive(fillsLayer);
    chart.current = { api, series, fills: fillsLayer, lines: [], fitted: false };
    api.subscribeCrosshairMove((param) => setTip(param.point ? fillsLayer.hit(param.point.x, param.point.y) : null));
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
    fillsLayer.set(latestFills.current, latestCloses.current);
    drawLines(chart.current, latestLines.current.lines, latestLines.current.k, t("avgEntryLine"), t("avgExitLine"), t("liqLine"));
    return () => {
      chart.current = null;
      api.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `t` only words the lines
  }, [host, theme, range, mag, link, mcap]);

  useEffect(() => {
    if (chart.current && points) paint(chart.current, points);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new view (price or market cap) makes a new chart, which paints for itself
  }, [points]);

  useEffect(() => {
    chart.current?.fills.set(shown, closes);
  }, [shown, closes]);

  // The lines follow the latest trade: a new trade replaces them, and they are drawn again at the market cap when that is shown.
  useEffect(() => {
    drawLines(chart.current, lines, k, t("avgEntryLine"), t("avgExitLine"), t("liqLine"));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `lineKey` stands for `lines`
  }, [lineKey, k]);

  return (
    <div className="flex flex-col gap-2 px-2 pb-2 pt-3">
      {/* The controls are one row that wraps as a whole (the ranges, then the price or market cap switch), and what the chart shows (lines and squares) is its own row below, so neither squeezes the other. */}
      <div className="flex flex-col gap-2 px-2">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <Segmented label={c("price")} value={range} onChange={setRange} options={RANGES.map((r) => ({ value: r, label: r }))} />
          {supply && supply > 0 && <Segmented label={c("price")} value={view} onChange={setView} options={[{ value: "price" as const, label: c("price") }, { value: "mcap" as const, label: t("chartMcap") }]} />}
        </div>
        {(lines?.entry || lines?.exit || lines?.liq || fills.length > 0) && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
            {lines?.entry ? <LegendItem swatch={<span className="h-0.5 w-4" style={{ background: ENTRY }} />} label={t("avgEntryLine")} /> : null}
            {lines?.exit ? <LegendItem swatch={<span className="h-0.5 w-4" style={{ background: EXIT }} />} label={t("avgExitLine")} /> : null}
            {lines?.liq ? <LegendItem swatch={<span className="h-0.5 w-4" style={{ background: LIQ }} />} label={t("liqLine")} /> : null}
            {fills.some((x) => x.side === "buy") && <LegendItem swatch={<FillMark side="buy" />} label={t("fillBuy")} />}
            {fills.some((x) => x.side === "sell") && <LegendItem swatch={<FillMark side="sell" />} label={t("fillSell")} />}
          </div>
        )}
      </div>
      <div className="relative h-[26rem] w-full">
        {!points && <ChartLoading className="absolute inset-0 h-full w-full" />}
        <div ref={setHost} className="size-full" />
        {tip && (
          <div
            role="tooltip"
            className="pointer-events-none absolute z-10 w-56 border border-border bg-popover p-3 text-xs"
            style={{ left: Math.max(4, Math.min(tip.x + 14, (host?.clientWidth ?? 0) - 228)), top: Math.max(4, tip.y - 20) }}
          >
            <p className="mb-2 flex items-center gap-2 text-sm font-bold">
              <FillMark side={tip.fill.side} /> {tip.fill.rows.find((r) => !r.label)?.value ?? (tip.fill.side === "buy" ? t("fillBuy") : t("fillSell"))}
            </p>
            <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
              {[
                { label: t("fillTime"), value: new Date(tip.fill.at * 1000).toLocaleString(locale, { dateStyle: "medium", timeStyle: "short" }) },
                ...(tip.fill.price === null ? [] : [{ label: mcap ? t("chartMcap") : t("fillPrice"), value: mcap ? fmtCompactUsd(tip.fill.price) : tip.fill.price.toFixed(decimalsFor(mag)) }]),
                ...tip.fill.rows.filter((r) => r.label),
              ].map((r) => (
                <div key={r.label} className="contents">
                  <dt className="text-muted-foreground">{r.label}</dt>
                  <dd className="text-right font-bold tabular-nums">{r.value}</dd>
                </div>
              ))}
            </dl>
          </div>
        )}
      </div>
    </div>
  );
}

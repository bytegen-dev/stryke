"use client";

import { CandlestickSeries, ColorType, createChart, HistogramSeries, LineStyle, type IChartApi, type IPriceLine, type ISeriesApi, type UTCTimestamp } from "lightweight-charts";
import { Check, Maximize2, Minimize2, Minus, Plus, Settings2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChartLoading } from "@/components/skeletons";
import { Marquee } from "@/components/kit/Marquee";
import { BUY, FillsPrimitive, SELL } from "@/components/fillsPrimitive";
import type { TradeLines } from "@/lib/tradeLines.ts";
import { tradeMarkers, type Closed, type FillMarker, type Opened } from "@/lib/perps/tradeMarkers.ts";
import { fmtChange, fmtCompactUsd } from "@/lib/tokens/format.ts";
import { INTERVALS, type Candle, type Interval } from "@/lib/tokens/chart.ts";
import { cn } from "@/lib/utils";
import { useRemembered } from "@/components/useRemembered";

/** The candle size a chart opens on. */
const FIRST: Interval = "15m";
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
type Toggle = "on" | "off";
const TOGGLE = ["on", "off"] as const;
const ICON_BUTTON = "grid size-8 shrink-0 place-items-center border border-border text-muted-foreground transition-colors hover:text-primary aria-expanded:text-primary";

/** The chart's settings, dropped down from a button. It is drawn inside the chart, so it is there in full screen too. */
function ChartSettings({ label, value, toggles }: { label: string; /** The price or market cap switch, where the coin has both. */ value: ReactNode; toggles: { id: string; label: string; value: Toggle; set: (v: Toggle) => void }[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const away = (e: PointerEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", away);
    window.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", away);
      window.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <div ref={box} className="relative">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} aria-label={label} title={label} className={ICON_BUTTON}>
        <Settings2 className="size-3.5" aria-hidden />
      </button>
      {open && (
        <div role="group" aria-label={label} className="absolute right-0 top-full z-20 mt-1 flex w-56 flex-col border border-border bg-popover text-xs">
          {value && <div className="flex justify-center border-b border-border p-2">{value}</div>}
          {toggles.map((x) => (
            <button key={x.id} type="button" role="switch" aria-checked={x.value === "on"} onClick={() => x.set(x.value === "on" ? "off" : "on")} className="flex items-center justify-between gap-3 px-3 py-2.5 text-left font-bold transition-colors hover:bg-primary/5">
              <span className={x.value === "on" ? undefined : "text-muted-foreground"}>{x.label}</span>
              <Check className={cn("size-3.5 text-primary", x.value !== "on" && "invisible")} strokeWidth={2.5} aria-hidden />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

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
 * A price's candlestick chart with its candle sizes, for a perps market or a token: it can be zoomed and dragged, and a square sits on the candle of each of the trader's own
 * buys (green, under it) and sells (red, over it). `url` is asked for each size and answers `{ points: Candle[] }`. When there are no candles to draw, `onFail` is called and
 * the caller shows something else. `price` only sets how many decimals are drawn. `lines` are the average entry and exit of the latest trade, drawn across the chart. With a
 * `supply` (the token's coins), a switch turns the chart from the price to the market cap: every candle, square and line is that many times its price.
 */
export function CandleView({ url, price, open, closed, lines, supply, onFail }: { url: (size: Interval) => string; price: number; /** The trader's open positions here. */ open: Opened[]; /** Their finished trades here. */ closed: Closed[]; lines?: TradeLines; /** How many coins the token has, which turns its price into its market cap. */ supply?: number | null; onFail: () => void }) {
  const t = useTranslations("perps");
  const c = useTranslations("common");
  const theme = useChartTheme();
  const [range, setRange] = useRemembered<Interval>("chart-interval", FIRST, INTERVALS);
  /** The choice that had too few candles to draw, when it is not the one the chart opens on. */
  const [bare, setBare] = useState<string | null>(null);
  /** The candle under the pointer, for the readout; the newest one when it is not on the chart. */
  const [hover, setHover] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const [native, setNative] = useState(false);
  const [laid, setLaid] = useState(false);
  const full = native || laid;
  const [view, setView] = useRemembered<"price" | "mcap">("chart-view", "price", ["price", "mcap"]);
  // What the chart shows, chosen under its settings button and the same on every chart.
  const [volumeShown, setVolumeShown] = useRemembered<Toggle>("chart-volume", "on", TOGGLE);
  const [readoutShown, setReadoutShown] = useRemembered<Toggle>("chart-readout", "on", TOGGLE);
  const [tradesShown, setTradesShown] = useRemembered<Toggle>("chart-trades", "on", TOGGLE);
  /** What each price is multiplied by: the supply when the market cap is shown, else nothing. */
  const k = view === "mcap" && supply && supply > 0 ? supply : 1;
  const mcap = k !== 1;
  // The candles read, with the address they were read for, so a range just switched to never shows the last range's.
  const [loaded, setLoaded] = useState<{ link: string; list: Candle[] } | null>(null);
  const link = url(range);
  const points = loaded?.link === link ? loaded.list : null;
  const [host, setHost] = useState<HTMLDivElement | null>(null);
  const chart = useRef<{ api: IChartApi; series: ISeriesApi<"Candlestick">; volume: ISeriesApi<"Histogram">; fills: FillsPrimitive; lines: IPriceLine[]; fitted: boolean } | null>(null);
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
    on.volume.setData(list.map((p) => ({ time: Math.floor(p.x / 1000) as UTCTimestamp, value: p.v ?? 0, color: p.y >= p.o ? `${UP}55` : `${DOWN}55` })));
    if (!on.fitted) {
      on.fitted = true;
      on.api.timeScale().fitContent();
      // Dragging asks for older candles only once the chart has settled on its first view.
      setTimeout(() => (older.current.armed = true), 400);
    }
  };

  useEffect(() => {
    latest.current = points;
    latestFills.current = tradesShown === "on" ? shown : [];
    latestCloses.current = closes;
    latestLines.current = { lines: tradesShown === "on" ? lines : undefined, k };
  });

  // A range, read from the start: the newest candles.
  useEffect(() => {
    let alive = true;
    older.current = { loading: false, done: false, armed: false };
    fetch(link, { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j: { points: Candle[] }) => {
        if (!alive) return;
        if (j.points.length < 2) none();
        else setLoaded({ link, list: j.points });
      })
      .catch(() => alive && none());
    // Only the chart the page opens on gives way to another: a choice with nothing to draw says so and keeps the buttons.
    function none() {
      if (range === FIRST) onFail();
      else setBare(link);
    }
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
      timeScale: { borderVisible: false, timeVisible: range !== "1d" },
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
    // Volume sits in the bottom fifth, on a scale of its own, under the candles.
    const volume = api.addSeries(HistogramSeries, { priceScaleId: "", priceFormat: { type: "volume" }, lastValueVisible: false, priceLineVisible: false });
    volume.priceScale().applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });
    series.priceScale().applyOptions({ scaleMargins: { top: 0.12, bottom: 0.22 } });
    const fillsLayer = new FillsPrimitive();
    series.attachPrimitive(fillsLayer);
    chart.current = { api, series, volume, fills: fillsLayer, lines: [], fitted: false };
    api.subscribeCrosshairMove((param) => {
      setTip(param.point ? fillsLayer.hit(param.point.x, param.point.y) : null);
      setHover(param.point && typeof param.time === "number" ? param.time : null);
    });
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

  // Volume off gives its room back to the candles.
  useEffect(() => {
    const on = chart.current;
    if (!on) return;
    on.volume.applyOptions({ visible: volumeShown === "on" });
    on.series.priceScale().applyOptions({ scaleMargins: { top: 0.12, bottom: volumeShown === "on" ? 0.22 : 0.08 } });
  }, [volumeShown, host, theme, range, mag, link, mcap]);

  useEffect(() => {
    chart.current?.fills.set(tradesShown === "on" ? shown : [], closes);
  }, [shown, closes, tradesShown, host, theme, range, mag, link, mcap]);

  // The lines follow the latest trade: a new trade replaces them, and they are drawn again at the market cap when that is shown.
  useEffect(() => {
    drawLines(chart.current, tradesShown === "on" ? lines : undefined, k, t("avgEntryLine"), t("avgExitLine"), t("liqLine"));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `lineKey` stands for `lines`
  }, [lineKey, k, tradesShown, host, theme, range, mag, link, mcap]);

  // Full screen is the browser's own where it has one for any element, else the chart laid over the page (an iPhone has none). Laid over, it is put straight into the page's
  // body, as a box inside it would otherwise hold it.
  useEffect(() => {
    const changed = () => setNative(!!document.fullscreenElement && document.fullscreenElement === box.current);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setLaid(false);
    document.addEventListener("fullscreenchange", changed);
    window.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("fullscreenchange", changed);
      window.removeEventListener("keydown", key);
    };
  }, []);
  const toggleFull = () => {
    if (native) void document.exitFullscreen();
    else if (laid) setLaid(false);
    else if (box.current?.requestFullscreen) void box.current.requestFullscreen().catch(() => setLaid(true));
    else setLaid(true);
  };

  const read = points ? (points.find((p) => Math.floor(p.x / 1000) === hover) ?? points[points.length - 1]) : null;
  const fmtAt = (n: number) => (mcap ? fmtCompactUsd(n * k) : n.toFixed(decimalsFor(mag)));
  const move = read ? ((read.y - read.o) / read.o) * 100 : 0;

  const chartView = (
    <div ref={box} className={cn("flex flex-col gap-2 px-2 pb-2 pt-3", full && "bg-background", laid && "fixed inset-0 z-[60]")}>
      {/* The controls are one row that wraps as a whole (the ranges, then the price or market cap switch), and what the chart shows (lines and squares) is its own row below, so neither squeezes the other. */}
      <div className="flex flex-col gap-2 px-2">
        {/* One row: the choices (which scroll on a screen too narrow for them), then the settings and full screen. */}
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0 overflow-x-auto [scrollbar-width:none]">
            <Segmented label={c("price")} value={range} onChange={setRange} options={INTERVALS.map((r) => ({ value: r, label: r }))} />
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <ChartSettings
              label={t("chartSettings")}
              value={supply && supply > 0 ? <Segmented label={c("price")} value={view} onChange={setView} options={[{ value: "price" as const, label: c("price") }, { value: "mcap" as const, label: t("chartMcap") }]} /> : null}
              toggles={[
                { id: "readout", label: t("chartFigures"), value: readoutShown, set: setReadoutShown },
                { id: "volume", label: t("chartVolume"), value: volumeShown, set: setVolumeShown },
                { id: "trades", label: t("chartTrades"), value: tradesShown, set: setTradesShown },
              ]}
            />
            <button type="button" onClick={toggleFull} aria-label={t(full ? "chartSmall" : "chartFull")} title={t(full ? "chartSmall" : "chartFull")} className={ICON_BUTTON}>
              {full ? <Minimize2 className="size-3.5" aria-hidden /> : <Maximize2 className="size-3.5" aria-hidden />}
            </button>
          </div>
        </div>
        {tradesShown === "on" && (lines?.entry || lines?.exit || lines?.liq || fills.length > 0) && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-muted-foreground">
            {lines?.entry ? <LegendItem swatch={<span className="h-0.5 w-4" style={{ background: ENTRY }} />} label={t("avgEntryLine")} /> : null}
            {lines?.exit ? <LegendItem swatch={<span className="h-0.5 w-4" style={{ background: EXIT }} />} label={t("avgExitLine")} /> : null}
            {lines?.liq ? <LegendItem swatch={<span className="h-0.5 w-4" style={{ background: LIQ }} />} label={t("liqLine")} /> : null}
            {fills.some((x) => x.side === "buy") && <LegendItem swatch={<FillMark side="buy" />} label={t("fillBuy")} />}
            {fills.some((x) => x.side === "sell") && <LegendItem swatch={<FillMark side="sell" />} label={t("fillSell")} />}
          </div>
        )}
      </div>
      {/* The candle under the pointer in figures, the newest one otherwise: one line, which slides to show the rest while it is pointed at, where there isn't room. */}
      {readoutShown === "on" && <Marquee onHover className="min-h-4 px-2 text-xs tabular-nums">
        {read && (
          <span className="inline-flex items-center gap-3">
            {[
              ["O", fmtAt(read.o)],
              ["H", fmtAt(read.h)],
              ["L", fmtAt(read.l)],
              ["C", fmtAt(read.y)],
            ].map(([name, value]) => (
              <span key={name} className="inline-flex gap-1">
                <span className="text-muted-foreground">{name}</span>
                <span className="font-bold">{value}</span>
              </span>
            ))}
            <span className={cn("font-bold", move >= 0 ? "text-primary" : "text-destructive")}>{fmtChange(move)}</span>
            {read.v !== undefined && (
              <span className="inline-flex gap-1">
                <span className="text-muted-foreground">{t("chartVolume")}</span>
                <span className="font-bold">{fmtCompactUsd(read.v)}</span>
              </span>
            )}
          </span>
        )}
      </Marquee>}
      <div className={cn("relative w-full", full ? "min-h-0 flex-1" : "h-[26rem]")}>
        {!points && bare !== link && <ChartLoading className="absolute inset-0 h-full w-full" />}
        {!points && bare === link && <p className="absolute inset-0 grid place-items-center text-sm text-muted-foreground">{t("chartNone")}</p>}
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
  return laid ? createPortal(chartView, document.body) : chartView;
}

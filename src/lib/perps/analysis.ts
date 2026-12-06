import { HYPERLIQUID_INFO_URL } from "./markets.ts";

/**
 * Price history for a Hyperliquid market and the indicators worked out from it. The numbers are computed here, in code, so the CoTrader reads them instead of estimating
 * from a price or two. Nothing here signs or sends anything.
 */

export interface Candle {
  /** Start of the candle, in milliseconds. */
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
  /** Volume in the market's own units. */
  v: number;
}

export const INTERVALS = ["15m", "1h", "4h", "1d"] as const;
export type Interval = (typeof INTERVALS)[number];
const MS: Record<Interval, number> = { "15m": 900_000, "1h": 3_600_000, "4h": 14_400_000, "1d": 86_400_000 };
/** How many candles are read for each interval. */
export const CANDLES = 200;

/** Reads the last `CANDLES` candles of a market. Hyperliquid names the coin as the market's own name ("BTC", "xyz:TSLA"). */
export async function fetchCandles(coin: string, interval: Interval, fetcher: typeof fetch = fetch, now = Date.now()): Promise<Candle[]> {
  const res = await fetcher(HYPERLIQUID_INFO_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ type: "candleSnapshot", req: { coin, interval, startTime: now - CANDLES * MS[interval], endTime: now } }),
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) throw new Error(`candles ${res.status}`);
  const json: unknown = await res.json();
  return parseCandles(json);
}

export function parseCandles(json: unknown): Candle[] {
  if (!Array.isArray(json)) return [];
  const out: Candle[] = [];
  for (const r of json as Record<string, unknown>[]) {
    const c = { t: Number(r?.t), o: Number(r?.o), h: Number(r?.h), l: Number(r?.l), c: Number(r?.c), v: Number(r?.v) };
    if (Object.values(c).every(Number.isFinite)) out.push(c);
  }
  return out.sort((a, b) => a.t - b.t);
}

const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;

export function sma(values: number[], period: number): number | null {
  return values.length >= period ? mean(values.slice(-period)) : null;
}

export function ema(values: number[], period: number): number | null {
  if (values.length < period) return null;
  const k = 2 / (period + 1);
  let e = mean(values.slice(0, period));
  for (const v of values.slice(period)) e = v * k + e * (1 - k);
  return e;
}

/** Wilder's relative strength index, 0 to 100. */
export function rsi(closes: number[], period = 14): number | null {
  if (closes.length <= period) return null;
  let gain = 0;
  let loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    if (d >= 0) gain += d;
    else loss -= d;
  }
  gain /= period;
  loss /= period;
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    gain = (gain * (period - 1) + Math.max(d, 0)) / period;
    loss = (loss * (period - 1) + Math.max(-d, 0)) / period;
  }
  return loss === 0 ? (gain === 0 ? 50 : 100) : 100 - 100 / (1 + gain / loss);
}

/** Average true range: how far a candle usually travels, in price. */
export function atr(candles: Candle[], period = 14): number | null {
  if (candles.length <= period) return null;
  const tr = candles.slice(1).map((c, i) => Math.max(c.h - c.l, Math.abs(c.h - candles[i].c), Math.abs(c.l - candles[i].c)));
  let a = mean(tr.slice(0, period));
  for (const t of tr.slice(period)) a = (a * (period - 1) + t) / period;
  return a;
}

const round = (x: number | null, d = 2): number | null => (x === null ? null : Number(x.toFixed(d)));
/** Keeps four significant digits, so a cheap coin's price is not rounded to nothing. */
const px = (x: number | null): number | null => (x === null ? null : Number(x.toPrecision(5)));

export interface Analysis {
  interval: Interval;
  candles: number;
  price: number;
  [key: string]: unknown;
}

/** What the candles say, as plain numbers with their units in the names. Null when there are too few candles to say anything. */
export function analyze(candles: Candle[], interval: Interval): Analysis | null {
  if (candles.length < 20) return null;
  const closes = candles.map((c) => c.c);
  const last = closes[closes.length - 1];
  const per = MS[interval];
  const back = (ms: number) => {
    const n = Math.round(ms / per);
    return n > 0 && closes.length > n ? ((last - closes[closes.length - 1 - n]) / closes[closes.length - 1 - n]) * 100 : null;
  };
  const s20 = sma(closes, 20);
  const s50 = sma(closes, 50);
  const e20 = ema(closes, 20);
  const r = rsi(closes);
  const a = atr(candles);
  const hi = Math.max(...candles.map((c) => c.h));
  const lo = Math.min(...candles.map((c) => c.l));
  const rets = closes.slice(1).map((c, i) => Math.log(c / closes[i]));
  const sd = Math.sqrt(mean(rets.map((x) => (x - mean(rets)) ** 2)));
  const recentVol = mean(candles.slice(-10).map((c) => c.v));
  const priorVol = mean(candles.slice(-50, -10).map((c) => c.v));
  const trend = s50 === null || s20 === null ? (last > s20! ? "up" : "down") : last > s20 && s20 > s50 ? "up" : last < s20 && s20 < s50 ? "down" : "sideways";
  return {
    interval,
    candles: candles.length,
    price: px(last)!,
    change_1h_percent: round(back(3_600_000)),
    change_24h_percent: round(back(86_400_000)),
    change_7d_percent: round(back(7 * 86_400_000)),
    trend,
    sma_20: px(s20),
    sma_50: px(s50),
    ema_20: px(e20),
    rsi_14: round(r, 1),
    rsi_reading: r === null ? null : r >= 70 ? "overbought" : r <= 30 ? "oversold" : "neutral",
    atr_14_percent_of_price: a === null ? null : round((a / last) * 100, 2),
    typical_candle_move_percent: round(sd * 100, 2),
    range_high: px(hi),
    range_low: px(lo),
    below_range_high_percent: round(((hi - last) / hi) * 100),
    above_range_low_percent: round(((last - lo) / lo) * 100),
    volume_vs_prior: priorVol > 0 ? round(recentVol / priorVol, 2) : null,
  };
}

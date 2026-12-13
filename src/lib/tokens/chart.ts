/** A token's price history from GeckoTerminal's candles for its deepest pool. The ranges, and turning the answer into points for the chart. */

export const RANGES = ["1D", "7D", "30D", "1Y"] as const;
export type Range = (typeof RANGES)[number];
export const isRange = (v: unknown): v is Range => typeof v === "string" && (RANGES as readonly string[]).includes(v);

/** For each range: the candle size and how many to ask for (about 100 to 365 points). */
export const RANGE_SPEC: Record<Range, { timeframe: "minute" | "hour" | "day"; aggregate: number; limit: number }> = {
  "1D": { timeframe: "minute", aggregate: 15, limit: 96 },
  "7D": { timeframe: "hour", aggregate: 1, limit: 168 },
  "30D": { timeframe: "hour", aggregate: 4, limit: 180 },
  "1Y": { timeframe: "day", aggregate: 1, limit: 365 },
};

/** A token's chart is picked by candle size instead, and dragging it back reads older ones. */
export const INTERVALS = ["1m", "5m", "15m", "1h", "4h", "1d"] as const;
export type Interval = (typeof INTERVALS)[number];
export const isInterval = (v: unknown): v is Interval => typeof v === "string" && (INTERVALS as readonly string[]).includes(v);
export const INTERVAL_SPEC: Record<Interval, (typeof RANGE_SPEC)[Range]> = {
  "1m": { timeframe: "minute", aggregate: 1, limit: 300 },
  "5m": { timeframe: "minute", aggregate: 5, limit: 300 },
  "15m": { timeframe: "minute", aggregate: 15, limit: 300 },
  "1h": { timeframe: "hour", aggregate: 1, limit: 300 },
  "4h": { timeframe: "hour", aggregate: 4, limit: 300 },
  "1d": { timeframe: "day", aggregate: 1, limit: 365 },
};

/** A candle: the close is `y`, with the open and the high and low of the same stretch. */
export interface Candle extends ChartPoint {
  o: number;
  h: number;
  l: number;
  /** What was traded in it, in US dollars. Absent where the source does not say. */
  v?: number;
}

export interface ChartPoint {
  /** Milliseconds since 1970. */
  x: number;
  /** The close, in US dollars. */
  y: number;
}

/**
 * GeckoTerminal answers `[seconds, open, high, low, close, volume]` newest first. These become candles, oldest first, dropping anything that is not a real price. An open,
 * high or low that is not a price is taken to be the close, and the high and low always cover the open and the close.
 */
export function parseOhlcv(json: unknown): Candle[] {
  const list = (json as { data?: { attributes?: { ohlcv_list?: unknown } } } | null)?.data?.attributes?.ohlcv_list;
  if (!Array.isArray(list)) return [];
  const out: Candle[] = [];
  const price = (v: unknown, close: number) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : close);
  for (const row of list) {
    if (!Array.isArray(row)) continue;
    const [t, open, high, low, close, volume] = row as unknown[];
    if (typeof t !== "number" || typeof close !== "number" || !Number.isFinite(close) || close <= 0) continue;
    const o = price(open, close);
    out.push({ x: t * 1000, y: close, o, h: Math.max(price(high, close), o, close), l: Math.min(price(low, close), o, close), ...(typeof volume === "number" && Number.isFinite(volume) && volume >= 0 ? { v: volume } : {}) });
  }
  return out.sort((a, b) => a.x - b.x);
}

/** The percent the price moved from the first point to the last, or null with fewer than two points. */
export function changeOver(points: ChartPoint[]): number | null {
  if (points.length < 2 || points[0].y === 0) return null;
  return ((points[points.length - 1].y - points[0].y) / points[0].y) * 100;
}

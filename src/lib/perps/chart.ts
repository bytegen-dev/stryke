/** A perps market's price history from Hyperliquid's candles, for the same ranges as a token's chart. */

import type { ChartPoint, Range } from "../tokens/chart.ts";
import { HYPERLIQUID_INFO_URL } from "./markets.ts";

const HOUR = 3_600_000;
/** For each range: the candle size and how far back it goes (about 100 to 365 points). */
export const CANDLE_SPEC: Record<Range, { interval: string; span: number }> = {
  "1D": { interval: "15m", span: 24 * HOUR },
  "7D": { interval: "1h", span: 7 * 24 * HOUR },
  "30D": { interval: "4h", span: 30 * 24 * HOUR },
  "1Y": { interval: "1d", span: 365 * 24 * HOUR },
};

/** Hyperliquid answers candles as `{ t: open ms, c: close as text, ... }`, oldest first. These become points, dropping anything that is not a real price. */
export function parseCandles(json: unknown): ChartPoint[] {
  if (!Array.isArray(json)) return [];
  const out: ChartPoint[] = [];
  for (const row of json) {
    const t = (row as { t?: unknown })?.t;
    const c = Number((row as { c?: unknown })?.c);
    if (typeof t === "number" && Number.isFinite(c) && c > 0) out.push({ x: t, y: c });
  }
  return out.sort((a, b) => a.x - b.x);
}

/** How long one range's candles are kept for everyone: a minute for a day, five minutes for longer. */
const ttl = (range: Range) => (range === "1D" ? 60_000 : 300_000);

/** A market's candles for a range, read at most once per range and market every minute or five for the whole process. Throws when Hyperliquid cannot be reached. */
export async function getCandles(market: string, range: Range, now: number = Date.now(), fetcher: typeof fetch = fetch): Promise<ChartPoint[]> {
  const g = globalThis as { __perpCandles?: Map<string, { at: number; points: ChartPoint[] }> };
  const cache = (g.__perpCandles ??= new Map());
  const key = `${market}|${range}`;
  const hit = cache.get(key);
  if (hit && now - hit.at < ttl(range)) return hit.points;
  const s = CANDLE_SPEC[range];
  const res = await fetcher(HYPERLIQUID_INFO_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ type: "candleSnapshot", req: { coin: market, interval: s.interval, startTime: now - s.span, endTime: now } }),
    signal: AbortSignal.timeout(8_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Hyperliquid answered ${res.status}`);
  const points = parseCandles(await res.json());
  if (cache.size > 500) cache.clear();
  cache.set(key, { at: now, points });
  return points;
}

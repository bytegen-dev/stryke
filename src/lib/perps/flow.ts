/** Buying and selling on one market, kept as one-minute buckets of dollars so thirty minutes is thirty small numbers. Pure. */
export const FLOW_WINDOW_MIN = 30;

export interface FlowBucket {
  buy: number;
  sell: number;
}

export type FlowBuckets = Map<number, FlowBucket>;

/** Add one trade (`side` "B" is a buyer taking, "A" a seller taking) at `timeMs`, worth `px * sz` dollars. Anything unreadable is ignored. */
export function addTrade(buckets: FlowBuckets, trade: { side?: unknown; px?: unknown; sz?: unknown; time?: unknown }): void {
  const value = Number(trade.px) * Number(trade.sz);
  const time = Number(trade.time);
  if (!Number.isFinite(value) || value <= 0 || !Number.isFinite(time) || time <= 0) return;
  if (trade.side !== "B" && trade.side !== "A") return;
  const minute = Math.floor(time / 60_000);
  const b = buckets.get(minute) ?? { buy: 0, sell: 0 };
  if (trade.side === "B") b.buy += value;
  else b.sell += value;
  buckets.set(minute, b);
}

/** Drop buckets older than the window. */
export function prune(buckets: FlowBuckets, nowMs: number): void {
  const oldest = Math.floor(nowMs / 60_000) - FLOW_WINDOW_MIN + 1;
  for (const m of buckets.keys()) if (m < oldest) buckets.delete(m);
}

/** The buy share (0 to 100) over the window and how many minutes it really covers, from the first minute recorded. Null when nothing was traded. */
export function summarize(buckets: FlowBuckets, nowMs: number, sinceMs: number): { buyShare: number; minutes: number } | null {
  const nowMin = Math.floor(nowMs / 60_000);
  const oldest = nowMin - FLOW_WINDOW_MIN + 1;
  let buy = 0;
  let total = 0;
  for (const [m, b] of buckets) {
    if (m < oldest) continue;
    buy += b.buy;
    total += b.buy + b.sell;
  }
  if (total <= 0) return null;
  const minutes = Math.max(1, Math.min(FLOW_WINDOW_MIN, Math.round((nowMs - sinceMs) / 60_000)));
  return { buyShare: (buy / total) * 100, minutes };
}

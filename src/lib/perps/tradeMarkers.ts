/**
 * The squares a market's chart draws for a trader's own fills: a green one under the candle where they bought and a red one over the candle where they sold. Opening a long
 * and closing a short are buys; opening a short and closing a long are sells. A fill is drawn on the candle it happened in, and not at all when it is outside the candles shown.
 */
export interface FillMarker {
  /** The candle's time, in seconds since 1970. */
  time: number;
  side: "buy" | "sell";
}

interface Opened {
  side: "long" | "short";
  /** Seconds since 1970. */
  openedAt: number;
}
interface Closed extends Opened {
  closedAt: number;
}

/** `candleTimes` are the candles' start times in milliseconds, oldest first. The result is oldest first. */
export function tradeMarkers(open: Opened[], closed: Closed[], candleTimes: number[]): FillMarker[] {
  if (candleTimes.length === 0) return [];
  const last = candleTimes[candleTimes.length - 1];
  const step = candleTimes.length > 1 ? last - candleTimes[candleTimes.length - 2] : 0;
  const place = (seconds: number, side: "buy" | "sell"): FillMarker[] => {
    const ms = seconds * 1000;
    if (!(seconds > 0) || ms < candleTimes[0] || ms >= last + step) return [];
    let at = candleTimes[0];
    for (const t of candleTimes) {
      if (t > ms) break;
      at = t;
    }
    return [{ time: Math.floor(at / 1000), side }];
  };
  const opens = (p: Opened) => place(p.openedAt, p.side === "long" ? "buy" : "sell");
  const closes = (p: Closed) => place(p.closedAt, p.side === "long" ? "sell" : "buy");
  return [...open.flatMap(opens), ...closed.flatMap((p) => [...opens(p), ...closes(p)])].sort((a, b) => a.time - b.time);
}

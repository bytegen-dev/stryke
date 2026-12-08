/**
 * The squares a market's chart draws for a trader's own fills: a green one (with a plus) where they bought and a red one (with a minus) where they sold. Opening a long and closing
 * a short are buys; opening a short and closing a long are sells. A square sits at the fill's price when it is known, else on its candle's close, and is not drawn at all when the
 * fill is outside the candles shown. Each carries the details its tooltip shows.
 */
export interface Row {
  label: string;
  value: string;
}

export interface FillMarker {
  /** The candle's time, in seconds since 1970. */
  time: number;
  /** When the fill happened, in seconds since 1970. */
  at: number;
  side: "buy" | "sell";
  /** The price it was at, or null when it was not kept. */
  price: number | null;
  /** The details the tooltip lists under its price and time. */
  rows: Row[];
}

export interface Opened {
  side: "long" | "short";
  /** Seconds since 1970. */
  openedAt: number;
  entryPx?: number | null;
  /** The details for the opening fill. */
  info?: Row[];
}
export interface Closed extends Opened {
  closedAt: number;
  exitPx?: number | null;
  /** The details for the closing fill. */
  closeInfo?: Row[];
}

/** `candleTimes` are the candles' start times in milliseconds, oldest first. The result is oldest first. */
export function tradeMarkers(open: Opened[], closed: Closed[], candleTimes: number[]): FillMarker[] {
  if (candleTimes.length === 0) return [];
  const last = candleTimes[candleTimes.length - 1];
  const step = candleTimes.length > 1 ? last - candleTimes[candleTimes.length - 2] : 0;
  const place = (seconds: number, side: "buy" | "sell", price: number | null | undefined, rows: Row[] | undefined): FillMarker[] => {
    const ms = seconds * 1000;
    if (!(seconds > 0) || ms < candleTimes[0] || ms >= last + step) return [];
    let at = candleTimes[0];
    for (const t of candleTimes) {
      if (t > ms) break;
      at = t;
    }
    return [{ time: Math.floor(at / 1000), at: seconds, side, price: price !== undefined && price !== null && price > 0 ? price : null, rows: rows ?? [] }];
  };
  const opens = (p: Opened) => place(p.openedAt, p.side === "long" ? "buy" : "sell", p.entryPx, p.info);
  const closes = (p: Closed) => place(p.closedAt, p.side === "long" ? "sell" : "buy", p.exitPx, p.closeInfo);
  return [...open.flatMap(opens), ...closed.flatMap((p) => [...opens(p), ...closes(p)])].sort((a, b) => a.time - b.time || a.at - b.at);
}

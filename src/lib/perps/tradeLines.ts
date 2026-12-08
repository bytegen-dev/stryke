/** The two price lines a market's chart draws for a trader: where they got in on average, and where they got out on average. Weighted by size, so a big trade counts for more. */
export interface TradeLines {
  entry: number | null;
  exit: number | null;
}

interface Opened {
  size: number;
  entryPx: number;
}
interface Closed extends Opened {
  exitPx: number;
}

const weighted = (rows: { size: number; px: number }[]): number | null => {
  const total = rows.reduce((s, r) => s + (r.size > 0 ? r.size : 0), 0);
  if (!(total > 0)) return null;
  return rows.reduce((s, r) => s + (r.size > 0 ? r.size * r.px : 0), 0) / total;
};

/** Entry is over the open positions and the finished trades; exit is over the finished trades alone. Null when there is nothing to average. */
export function tradeLines(open: Opened[], closed: Closed[]): TradeLines {
  return {
    entry: weighted([...open, ...closed].map((p) => ({ size: p.size, px: p.entryPx }))),
    exit: weighted(closed.map((p) => ({ size: p.size, px: p.exitPx }))),
  };
}

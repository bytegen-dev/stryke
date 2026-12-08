/**
 * The two lines a chart draws across a trade: where the trader got in on average and, once they have sold, where they got out on average. They belong to the latest trade, a
 * trade being from the buy that opened it to the sell that closed it: while one is open its lines are drawn (weighted when there are several, such as the same token in two
 * wallets), and with none open the last finished trade's. The next trade to open replaces them.
 */
export interface TradeLines {
  entry: number | null;
  exit: number | null;
  /** Where an open leveraged position is liquidated, when there is one (perps only; a finished trade has none). */
  liq?: number | null;
}

interface OpenTrade {
  entry: number | null;
  /** The average sell so far, when some of it was sold. */
  exit?: number | null;
  /** How much each counts for when there are several, such as the tokens held. */
  weight?: number;
}
interface ClosedTrade {
  closedAt: number;
  entry: number | null;
  exit: number | null;
}

const weighted = (rows: { price: number | null | undefined; weight: number }[]): number | null => {
  const used = rows.filter((r) => r.price !== null && r.price !== undefined && r.price > 0 && r.weight > 0) as { price: number; weight: number }[];
  const total = used.reduce((s, r) => s + r.weight, 0);
  return total > 0 ? used.reduce((s, r) => s + r.price * r.weight, 0) / total : null;
};

export function tradeLines(open: OpenTrade[], closed: ClosedTrade[]): TradeLines {
  if (open.length > 0) {
    return { entry: weighted(open.map((o) => ({ price: o.entry, weight: o.weight ?? 1 }))), exit: weighted(open.map((o) => ({ price: o.exit, weight: o.weight ?? 1 }))) };
  }
  const last = [...closed].sort((a, b) => b.closedAt - a.closedAt)[0];
  return last ? { entry: last.entry && last.entry > 0 ? last.entry : null, exit: last.exit && last.exit > 0 ? last.exit : null } : { entry: null, exit: null };
}

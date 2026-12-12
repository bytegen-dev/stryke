/** What a swap fill cost against the market price of the minute it happened in. Pure: the fills and the candles are passed in. */

/** One swap by the wallet: tokens against the chain's own coin (SOL), after network fees and tips. */
export interface Fill {
  signature: string;
  mint: string;
  side: "buy" | "sell";
  /** Whole tokens received (buy) or given up (sell). */
  tokens: number;
  /** The chain's coin spent (buy) or received (sell). */
  amount: number;
  /** Seconds since 1970. */
  time: number;
}

/** A one-minute candle of the token's deepest pool, priced in the chain's coin (SOL per token). */
export interface MinuteCandle {
  /** Start of the minute, seconds since 1970. */
  t: number;
  o: number;
  h: number;
  l: number;
  c: number;
}

export interface ExecutionRow {
  signature: string;
  mint: string;
  side: "buy" | "sell";
  time: number;
  tokens: number;
  /** What the fill paid or got per token, in SOL. */
  fillPrice: number;
  /** The middle of that minute's candle (the average of its open and close), in SOL per token. */
  marketPrice: number;
  /** Whether the fill price fell between the minute's low and high. Inside, the gap cannot be told from ordinary movement within the minute. */
  insideRange: boolean;
  /** The extra paid (a buy) or the amount given up (a sell) against the market price, in SOL. Negative when the fill beat it. */
  costSol: number;
  /** The same as a percent of the market value of the tokens. */
  costPct: number;
}

export interface ExecutionReport {
  rows: ExecutionRow[];
  /** Fills left out, and why. */
  skipped: { noCandle: number; badFill: number };
  totals: {
    /** The sum of every row's cost, in SOL. */
    costSol: number;
    /** What the compared fills were worth at the market price, in SOL. */
    notionalSol: number;
    /** The cost as a percent of that value. Null with nothing compared. */
    costPct: number | null;
    /** Rows whose fill was outside the minute's range: the gap there is more than noise. */
    outsideRange: number;
    /** The cost of those rows alone, in SOL. */
    outsideRangeCostSol: number;
  };
}

const MINUTE = 60;

/** The candle that holds a moment, or null. `candles` need not be sorted. */
export function candleAt(candles: MinuteCandle[], time: number): MinuteCandle | null {
  const start = Math.floor(time / MINUTE) * MINUTE;
  return candles.find((c) => c.t === start) ?? null;
}

/** Compares each fill with the market price of its minute and totals what the fills cost. */
export function executionReport(fills: Fill[], candlesByMint: Map<string, MinuteCandle[]>): ExecutionReport {
  const rows: ExecutionRow[] = [];
  const skipped = { noCandle: 0, badFill: 0 };
  for (const f of fills) {
    if (!(f.tokens > 0) || !(f.amount > 0) || !Number.isFinite(f.tokens) || !Number.isFinite(f.amount)) {
      skipped.badFill++;
      continue;
    }
    const candle = candleAt(candlesByMint.get(f.mint) ?? [], f.time);
    if (!candle || !(candle.o > 0) || !(candle.c > 0)) {
      skipped.noCandle++;
      continue;
    }
    const fillPrice = f.amount / f.tokens;
    const marketPrice = (candle.o + candle.c) / 2;
    const costSol = (f.side === "buy" ? fillPrice - marketPrice : marketPrice - fillPrice) * f.tokens;
    rows.push({
      signature: f.signature,
      mint: f.mint,
      side: f.side,
      time: f.time,
      tokens: f.tokens,
      fillPrice,
      marketPrice,
      insideRange: fillPrice >= candle.l && fillPrice <= candle.h,
      costSol,
      costPct: (costSol / (marketPrice * f.tokens)) * 100,
    });
  }
  const notional = rows.reduce((s, r) => s + r.marketPrice * r.tokens, 0);
  const outside = rows.filter((r) => !r.insideRange);
  return {
    rows: rows.sort((a, b) => b.time - a.time),
    skipped,
    totals: {
      costSol: rows.reduce((s, r) => s + r.costSol, 0),
      notionalSol: notional,
      costPct: notional > 0 ? (rows.reduce((s, r) => s + r.costSol, 0) / notional) * 100 : null,
      outsideRange: outside.length,
      outsideRangeCostSol: outside.reduce((s, r) => s + r.costSol, 0),
    },
  };
}

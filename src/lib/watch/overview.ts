import type { Rules, Unit } from "../cotrader/rules.ts";
import type { PositionView } from "./types.ts";

/**
 * The figures behind the Overview's chart, its "Monitoring" list and its record. Pure: the screen passes in what it has read and a way to turn an amount
 * into the one unit the totals are shown in (null when that cannot be done yet, and then the amount is left out rather than counted as zero).
 */

export type ToUnit = (amount: number, from: Unit) => number | null;

/** A point on the P&L line: x in milliseconds, y in the shared unit. */
export interface Point {
  x: number;
  y: number;
}

/**
 * The P&L over a window as a line that steps at each sell (flat in between): it starts at zero when the window opens, adds what each sell in the window made, and ends now at `total`
 * (the P&L tile's figure, which also counts the gain on positions opened in the window). So the line's last step is the open positions, and it always ends where the
 * tile says.
 */
export function pnlLine(sells: { time: number; result?: number; unit: Unit }[], since: number, now: number, total: number, toUnit: ToUnit): Point[] {
  const points: Point[] = [{ x: since * 1000, y: 0 }];
  let sum = 0;
  const inWindow = sells.filter((s) => s.result !== undefined && Number.isFinite(s.result) && s.time >= since && s.time <= now).sort((a, b) => a.time - b.time);
  // Each change is a step: the line holds its level until the moment of the sell (a millisecond before it), then jumps.
  const step = (x: number, y: number) => {
    const last = points[points.length - 1];
    if (y !== last.y && x - 1 > last.x) points.push({ x: x - 1, y: last.y });
    points.push({ x, y });
  };
  for (const s of inWindow) {
    const v = toUnit(s.result as number, s.unit);
    if (v === null) continue;
    sum += v;
    step(s.time * 1000, sum);
  }
  step(now * 1000, total);
  return points;
}

export type RuleKind = "stop" | "trim" | "daily-target" | "daily-loss";

/** One rule and how far along the way to it a position (or a wallet's day) has come. */
export interface NearRule {
  key: string;
  kind: RuleKind;
  wallet: string;
  walletName: string;
  unit: Unit;
  /** The token, for a position's rule. Absent for a wallet's daily rule. */
  mint?: string;
  /** Share of the way to the rule: 0 is nowhere near, 1 is there. Past 1 it has been reached. */
  progress: number;
  /** Where it is now: the gain in percent for a position, today's result for a day. */
  at: number;
  /** Where the rule is: the stop or trim in percent (a stop as a negative number), or the daily amount (a loss as a negative number). */
  target: number;
}

type WatchForRules = { wallet: string; name: string; unit: Unit; rules: Rules; view: PositionView[]; resultToday: number };

/** Whether a wallet has any rule this list can measure. */
export const hasMeasurableRules = (r: Rules): boolean => r.stopAlertPct !== undefined || (r.trims?.length ?? 0) > 0 || r.dailyTarget !== undefined || r.dailyMaxLoss !== undefined;

/**
 * Every measurable rule that something has started moving toward, closest first: a position's stop (how far it has fallen toward it) and its next trim (how far it has
 * risen toward it), and a wallet's daily target and daily loss limit. A trim already passed is not listed; the next one up is. Positions with no price or no cost are
 * left out, since the percentage rules are measured from what was put in. The give-back rule is not here: it needs the position's best value, which is not shown.
 */
export function nearRules(watches: WatchForRules[]): NearRule[] {
  const out: NearRule[] = [];
  for (const w of watches) {
    const base = { wallet: w.wallet, walletName: w.name, unit: w.unit };
    const { stopAlertPct, trims = [], dailyTarget, dailyMaxLoss } = w.rules;
    for (const p of w.view) {
      if (p.value === null || p.gainPct === null || !(p.cost > 0)) continue;
      const g = p.gainPct;
      if (stopAlertPct !== undefined && stopAlertPct > 0 && g < 0) {
        out.push({ ...base, key: `${w.wallet}:${p.mint}:stop`, kind: "stop", mint: p.mint, progress: -g / stopAlertPct, at: g, target: -stopAlertPct });
      }
      const next = trims.filter((t) => t.atGainPct > g).sort((a, b) => a.atGainPct - b.atGainPct)[0];
      if (next && next.atGainPct > 0 && g > 0) {
        out.push({ ...base, key: `${w.wallet}:${p.mint}:trim:${next.atGainPct}`, kind: "trim", mint: p.mint, progress: g / next.atGainPct, at: g, target: next.atGainPct });
      }
    }
    if (dailyTarget !== undefined && dailyTarget > 0 && w.resultToday > 0) {
      out.push({ ...base, key: `${w.wallet}:daily-target`, kind: "daily-target", progress: w.resultToday / dailyTarget, at: w.resultToday, target: dailyTarget });
    }
    if (dailyMaxLoss !== undefined && dailyMaxLoss > 0 && w.resultToday < 0) {
      out.push({ ...base, key: `${w.wallet}:daily-loss`, kind: "daily-loss", progress: -w.resultToday / dailyMaxLoss, at: w.resultToday, target: -dailyMaxLoss });
    }
  }
  return out.sort((a, b) => b.progress - a.progress);
}

/** A finished trade, as the record reads it. */
export interface ClosedForRecord {
  mint: string;
  result: number;
  pct: number | null;
  openedAt: number;
  closedAt: number;
  unit: Unit;
}

export interface TradeRecord {
  /** Finished trades in the window. */
  count: number;
  wins: number;
  losses: number;
  /** Wins as a share of trades that made or lost something (0 to 1), or null when there were none. */
  winRate: number | null;
  /** The best and worst by percent made, with what they made in the shared unit. Null when no trade in the window had a cost to measure from. */
  best: { mint: string; pct: number; amount: number | null } | null;
  worst: { mint: string; pct: number; amount: number | null } | null;
  /** Average time from opening to closing, in seconds, or null when there were none. */
  avgHold: number | null;
}

/** The record of the trades finished since `since`: how many, how many made money, the best and the worst, and how long they were held on average. */
export function tradeRecord(closed: ClosedForRecord[], since: number, toUnit: ToUnit): TradeRecord {
  const done = closed.filter((c) => c.closedAt >= since);
  const wins = done.filter((c) => c.result > 0).length;
  const losses = done.filter((c) => c.result < 0).length;
  const measured = done.filter((c): c is ClosedForRecord & { pct: number } => c.pct !== null && Number.isFinite(c.pct));
  const pick = (c: (ClosedForRecord & { pct: number }) | undefined) => (c ? { mint: c.mint, pct: c.pct, amount: toUnit(c.result, c.unit) } : null);
  const byPct = [...measured].sort((a, b) => b.pct - a.pct);
  return {
    count: done.length,
    wins,
    losses,
    winRate: wins + losses > 0 ? wins / (wins + losses) : null,
    best: pick(byPct[0]),
    worst: byPct.length > 1 ? pick(byPct[byPct.length - 1]) : null,
    avgHold: done.length > 0 ? done.reduce((s, c) => s + (c.closedAt - c.openedAt), 0) / done.length : null,
  };
}

/** A length of time held, short: "40 min", "5 h", "3 days". Under a minute is "under a minute". */
export function holdLabel(seconds: number): string {
  if (seconds < 60) return "under a minute";
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`;
  if (seconds < 48 * 3600) return `${Math.round(seconds / 3600)} h`;
  return `${Math.round(seconds / 86_400)} days`;
}

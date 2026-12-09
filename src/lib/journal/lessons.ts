import { isWin, latestScore } from "./score.ts";
import type { JournalEntry, JournalKind } from "./types.ts";

/** How many scored suggestions a pattern needs before it says anything: fewer is luck. */
export const MIN_CASES = 3;

/** Leverage at or above this counts as high. */
export const HIGH_LEVERAGE = 10;

/**
 * Something the journal learned. A `rule` is a pattern that lost most of the time (be careful), a `setup` one that won most of the time (worth repeating). It is worked out from
 * the scored suggestions alone, so each lesson can name the entries behind it, and it appears and goes away as results come in.
 */
export interface Lesson {
  type: "rule" | "setup";
  /** What it is about: one market in one direction, or every high-leverage trade. */
  scope: { by: "market"; market: string; kind: JournalKind; direction: 1 | -1 } | { by: "leverage" };
  wins: number;
  total: number;
  avgReturnPct: number;
  /** The entries behind it, newest first. */
  evidence: string[];
}

const round1 = (n: number) => Math.round(n * 10) / 10;

function judge(scope: Lesson["scope"], cases: { id: string; ret: number }[]): Lesson | null {
  if (cases.length < MIN_CASES) return null;
  const wins = cases.filter((c) => c.ret > 0).length;
  const share = wins / cases.length;
  const type = share <= 1 / 3 ? "rule" : share >= 2 / 3 ? "setup" : null;
  if (!type) return null;
  return { type, scope, wins, total: cases.length, avgReturnPct: round1(cases.reduce((s, c) => s + c.ret, 0) / cases.length), evidence: cases.map((c) => c.id) };
}

/**
 * The lessons in a list of entries, rules first and then the ones with the most cases. A suggestion counts by its latest score, whether or not it was placed (a passed one is
 * what it would have made). Pure.
 */
export function lessonsOf(entries: JournalEntry[]): Lesson[] {
  const scored = entries
    .map((e) => ({ e, s: latestScore(e) }))
    .filter((x): x is { e: JournalEntry; s: NonNullable<ReturnType<typeof latestScore>> } => !!x.s && x.s.returnPct !== null && x.e.direction !== 0 && x.e.status !== "pending")
    .sort((a, b) => b.e.createdAt - a.e.createdAt);

  const byMarket = new Map<string, { scope: Extract<Lesson["scope"], { by: "market" }>; cases: { id: string; ret: number }[] }>();
  for (const { e, s } of scored) {
    const market = e.symbol || e.subject;
    const key = `${market.toLowerCase()}|${e.kind}|${e.direction}`;
    const group = byMarket.get(key) ?? { scope: { by: "market" as const, market, kind: e.kind, direction: e.direction as 1 | -1 }, cases: [] };
    group.cases.push({ id: e.id, ret: s.returnPct! });
    byMarket.set(key, group);
  }
  const out: Lesson[] = [];
  for (const g of byMarket.values()) {
    const l = judge(g.scope, g.cases);
    if (l) out.push(l);
  }
  const high = scored.filter(({ e }) => (e.leverage ?? 0) >= HIGH_LEVERAGE).map(({ e, s }) => ({ id: e.id, ret: s.returnPct! }));
  const l = judge({ by: "leverage" }, high);
  if (l) out.push(l);
  return out.sort((a, b) => (a.type === b.type ? b.total - a.total : a.type === "rule" ? -1 : 1));
}

/** How suggestions made with the journal's memory did against those made without it: the question of whether memory helps. */
export interface MemoryCompare {
  with: { scored: number; wins: number; avgReturnPct: number | null };
  without: { scored: number; wins: number; avgReturnPct: number | null };
}

/** Compares scored suggestions by whether the CoTrader had the journal's memory for that market when it made them. Pure. */
export function memoryCompare(entries: JournalEntry[]): MemoryCompare {
  const side = (informed: boolean) => {
    const rows = entries.filter((e) => e.informed === informed && e.direction !== 0).map((e) => latestScore(e)).filter((s): s is NonNullable<typeof s> => !!s && s.returnPct !== null);
    return { scored: rows.length, wins: rows.filter((s) => isWin(s)).length, avgReturnPct: rows.length ? round1(rows.reduce((sum, s) => sum + s.returnPct!, 0) / rows.length) : null };
  };
  return { with: side(true), without: side(false) };
}

import { lessonsOf, type Lesson } from "./lessons.ts";
import { isWin, latestScore } from "./score.ts";
import type { JournalEntry, JournalKind } from "./types.ts";

/** What the CoTrader asks the journal: which market, and optionally which kind or side. */
export interface RecallQuery {
  /** A ticker or a token address; matched without regard to case. */
  market: string;
  kind?: JournalKind;
  /** Only decisions that gain when the price rises (1) or falls (-1). */
  direction?: 1 | -1;
}

export interface RecallSummary {
  /** How many entries matched, and how many of them had a result at that time. */
  matched: number;
  scored: number;
  /** Decisions that were placed: how many won and lost, and the average result. */
  taken: { wins: number; losses: number; avgReturnPct: number | null };
  /** Suggestions that were not placed: how many would have won. Passing was right when this is low. */
  notTaken: { wouldHaveWon: number; wouldHaveLost: number };
  /** What the journal has learned about this market, when it has enough results to say. */
  lessons: Lesson[];
  recent: { when: number; summary: string; status: string; returnPct: number | null; horizonHours: number | null; reason: string }[];
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * What the journal knew about a market at one moment. It sees only entries that had been suggested by then, and only the scores that had been taken by then (a score is
 * dropped when `asOf` is before it was taken), so asking about the past can never use what happened later. Pure.
 */
export function recall(entries: JournalEntry[], query: RecallQuery, asOf: number, limit = 5): RecallSummary {
  const known = entries
    .filter((e) => e.createdAt <= asOf && (same(e.subject, query.market) || same(e.symbol, query.market)) && (!query.kind || e.kind === query.kind) && (!query.direction || e.direction === query.direction))
    .map((e) => ({ ...e, scores: e.scores.filter((s) => s.at <= asOf) }))
    .sort((a, b) => b.createdAt - a.createdAt);
  const result = (e: JournalEntry) => latestScore(e);
  const scored = known.filter((e) => result(e));
  const taken = scored.filter((e) => e.status === "taken");
  const passed = scored.filter((e) => e.status !== "taken" && e.status !== "pending");
  const wins = taken.filter((e) => isWin(result(e)!)).length;
  const avg = taken.length ? taken.reduce((s, e) => s + result(e)!.returnPct!, 0) / taken.length : null;
  return {
    matched: known.length,
    scored: scored.length,
    taken: { wins, losses: taken.length - wins, avgReturnPct: avg === null ? null : Math.round(avg * 10) / 10 },
    notTaken: { wouldHaveWon: passed.filter((e) => isWin(result(e)!)).length, wouldHaveLost: passed.filter((e) => !isWin(result(e)!)).length },
    lessons: lessonsOf(known).filter((l) => l.scope.by === "market"),
    recent: known.slice(0, limit).map((e) => {
      const s = result(e);
      return { when: e.createdAt, summary: e.summary, status: e.status, returnPct: s?.returnPct === null || !s ? null : Math.round(s.returnPct * 10) / 10, horizonHours: s ? s.horizon / 3600 : null, reason: e.reason };
    }),
  };
}

/** What the journal showed the CoTrader when it made one suggestion, worked out afterwards: the earlier cases in that market as they stood at that moment. */
export interface Trace {
  matched: number;
  scored: number;
  cases: { summary: string; status: string; returnPct: number | null; afterSeconds: number | null }[];
}

/** The trace of one entry: `recall` for its market as of just before it was made, so the entry itself and everything after it are left out. Pure. */
export function traceOf(entries: JournalEntry[], entry: JournalEntry, limit = 3): Trace {
  const r = recall(entries.filter((e) => e.id !== entry.id), { market: entry.symbol || entry.subject, kind: entry.kind }, entry.createdAt - 1, limit);
  return { matched: r.matched, scored: r.scored, cases: r.recent.map((c) => ({ summary: c.summary, status: c.status, returnPct: c.returnPct, afterSeconds: c.horizonHours === null ? null : c.horizonHours * 3600 })) };
}

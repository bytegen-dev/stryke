import { isWin, latestScore } from "./score.ts";
import type { JournalEntry } from "./types.ts";

/** The numbers at the top of the journal screen. */
export interface JournalStats {
  total: number;
  /** Placed suggestions that have a result, and how many of them won. */
  placed: { scored: number; wins: number; avgReturnPct: number | null };
  /** Suggestions that were not placed and have a result, and how many would have won. */
  passed: { scored: number; wouldHaveWon: number };
  /** Suggestions still waiting for their first score. */
  waiting: number;
}

/** The headline numbers for a list of entries. Pure. */
export function statsOf(entries: JournalEntry[]): JournalStats {
  const scored = entries.map((e) => ({ e, s: latestScore(e) }));
  const placed = scored.filter((x) => x.s && x.e.status === "taken");
  const passed = scored.filter((x) => x.s && (x.e.status === "declined" || x.e.status === "skipped"));
  const avg = placed.length ? placed.reduce((sum, x) => sum + x.s!.returnPct!, 0) / placed.length : null;
  return {
    total: entries.length,
    placed: { scored: placed.length, wins: placed.filter((x) => isWin(x.s!)).length, avgReturnPct: avg === null ? null : Math.round(avg * 10) / 10 },
    passed: { scored: passed.length, wouldHaveWon: passed.filter((x) => isWin(x.s!)).length },
    waiting: entries.filter((e) => e.direction !== 0 && !latestScore(e)).length,
  };
}

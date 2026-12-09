/**
 * The journal: a record of every trade the CoTrader suggested, what the person did with it, and how it turned out. Each entry is scored later against the price history, so
 * the CoTrader (and the person) can see what has worked.
 */

/** What kind of market the decision was in. A prediction market is kept but not scored yet: there is no price history to score it with. */
export type JournalKind = "spot" | "perp" | "strike" | "predict";

/** What the person did with the suggestion: nothing yet, placed it, closed the review without placing, or never answered. */
export type JournalStatus = "pending" | "taken" | "declined" | "skipped";

/** How long after the suggestion each score is taken, in seconds: an hour, a day and a week. */
export const HORIZONS = [3_600, 86_400, 604_800] as const;

/** A suggestion is called skipped when it has had no answer for this long (seconds). */
export const SKIP_AFTER = 3_600;

/** One score, taken a horizon after the suggestion. Nulls: the price could not be found for that moment. */
export interface JournalScore {
  horizon: number;
  /** When the score was taken (ms since 1970). */
  at: number;
  /** The price at the horizon, in dollars. */
  price: number | null;
  /** What the decision would have made or lost by then, in percent, counting leverage. Positive is a gain. */
  returnPct: number | null;
}

export interface JournalEntry {
  id: string;
  accountId: string;
  agentId: string;
  kind: JournalKind;
  /** What it is a decision about: a token's address, a perps market, or a prediction market's id. */
  subject: string;
  chain: string | null;
  /** What a trader calls it, for showing. */
  symbol: string;
  /** +1 when the decision gains if the price rises (a buy, a long), -1 when it gains if the price falls (a sell, a short), 0 when it cannot be scored. */
  direction: 1 | -1 | 0;
  action: "open" | "close" | "buy" | "sell";
  /** A short line saying what was suggested: "Buy $200 of Bonk". */
  summary: string;
  sizeUsd: number | null;
  leverage: number | null;
  /** The CoTrader's reasoning when it made the suggestion, shortened. */
  reason: string;
  status: JournalStatus;
  /** Names the suggestion across a reload (see `proposalKey`), so its answer finds this entry. */
  key: string;
  /** The tools the CoTrader looked at before this reply, in order and without repeats: what it checked. */
  looked: string[];
  /** True when the CoTrader read the journal for this market before suggesting it, and the journal had scored results to show. Tells apart suggestions made with memory from those made without. */
  informed: boolean;
  /** The price when it was suggested, in dollars, once it has been found. */
  entryPrice: number | null;
  scores: JournalScore[];
  /** When it was suggested (ms since 1970). */
  createdAt: number;
}

/** What is needed to start an entry: the rest starts empty. */
export type NewJournalEntry = Omit<JournalEntry, "id" | "status" | "entryPrice" | "scores">;

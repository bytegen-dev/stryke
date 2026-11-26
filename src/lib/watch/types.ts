import type { Receive, Trade } from "../chain/types.ts";
import type { Alert, Memory, Rules, Unit } from "../cotrader/rules.ts";

/** What was read from the chain for a wallet: its trades and transfers in so far, and the newest transaction seen (a later check reads only what is newer). */
export interface WatchState {
  trades: Trade[];
  receives: Receive[];
  newestSig: string | null;
  /** When the last check ran, in seconds since 1970. */
  checkedAt: number;
  /** The wallet's SOL balance at the last check that could read it, or null when none could. */
  solBalance?: number | null;
  /** The wallet's USDC balance in dollars at the last check that could read it, or null. */
  usdcBalance?: number | null;
}

/** One open position as shown: what it cost, what it is worth now, and the gain, where a price could be found. */
export interface PositionView {
  mint: string;
  tokens: number;
  cost: number;
  openedAt: number;
  free: boolean;
  /** What the tokens are worth now, in the unit. Null when no recent price was found. */
  value: number | null;
  /** The gain over cost, in percent. Null when there is no value or no cost. */
  gainPct: number | null;
}

export interface Watch {
  id: string;
  accountId: string;
  wallet: string;
  /** What the person calls it. Empty when they have not named it. */
  name: string;
  unit: Unit;
  rules: Rules;
  /** Null until the first check. */
  state: WatchState | null;
  memory: Memory;
  view: PositionView[];
  /** Today's result as of the last check (see check.ts for what it counts). */
  resultToday: number;
  /** The person's time zone, as minutes ahead of UTC, for "today". */
  utcOffsetMinutes: number;
  createdAt: number;
}

export interface StoredAlert extends Alert {
  id: number;
  accountId: string;
  watchId: string;
  read: boolean;
}

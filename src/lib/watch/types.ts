import type { ChainId } from "../chain/chains.ts";
import type { Receive, Trade } from "../chain/types.ts";
import type { Alert, Memory, Rules, Unit } from "../cotrader/rules.ts";

/** What was read from the chain for a wallet: its trades and transfers in so far, and the newest transaction seen (a later check reads only what is newer). */
export interface WatchState {
  trades: Trade[];
  receives: Receive[];
  newestSig: string | null;
  /** When the last check ran, in seconds since 1970. */
  checkedAt: number;
  /** The wallet's balance of the chain's own coin (SOL, ETH, BNB) at the last check that could read it, or null when none could. */
  nativeBalance?: number | null;
  /** The wallet's stablecoins in dollars at the last check that could read it, or null. */
  stableBalance?: number | null;
  /** Why the last check could not finish, or null when the last check finished (or none has run yet). */
  lastError?: string | null;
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
  /** The chain this wallet is watched on. One watch is one (chain, address) pair. */
  chain: ChainId;
  wallet: string;
  /** What the person calls it. Empty when they have not named it. */
  name: string;
  /** The money this watch's figures and rules are counted in: dollars, or this chain's own coin. */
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
  /** Where the coin or market in the title leads, when it is not the token's own page (a demo trade's demo page, a perps market). Only alerts made in this browser have one. */
  link?: string;
  /** The name in the title that is that link, when the alert has no coin address to name it by (a perps market). */
  ticker?: string;
}

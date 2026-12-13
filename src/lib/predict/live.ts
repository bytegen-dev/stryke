/** One yes/no market inside a live event, with its price now. */
export interface LiveMarket {
  id: string;
  title: string;
  /** The chance of YES now, 0 to 1, from the price to buy YES. */
  yes: number;
  /** The chance of NO now, 0 to 1, from the price to buy NO. */
  no: number;
  /** Dollars traded in this market. */
  volume: number;
}

/** A live event: a real-world question with one or more yes/no markets, as Jupiter lists it. */
export interface LiveEvent {
  id: string;
  title: string;
  category: string;
  /** Where the event's markets come from, such as "polymarket". */
  provider: string;
  image: string | null;
  /** When it closes, in seconds. */
  close: number;
  /** Dollars traded in all of its markets. */
  volume: number;
  /** The markets with the most trading first, at most a handful. */
  markets: LiveMarket[];
  /** Every market, kept on the server; the list sends only `markets`, and the rest when an event is opened. */
  all?: LiveMarket[];
  /** How many markets the event has in all. */
  marketCount: number;
}

/** Whether an event is a round answered Up or Down (such as Bitcoin today), by its two answers. */
export const isUpDownEvent = (e: Pick<LiveEvent, "markets">) => e.markets.length === 2 && ["up", "down"].every((side) => e.markets.some((m) => m.title.trim().toLowerCase() === side));

/** USDC on Solana, the dollar a live order is paid in. */
export const USDC_MINT = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
/** The smallest order Jupiter takes, in dollars. */
export const MIN_ORDER_USD = 5;

/** Jupiter's prices and an event's volume are in micro dollars; a single market's volume is already in dollars. */
export const microToDollars = (n: number) => n / 1_000_000;

/** One open position in a live market, in dollars. `claimable` once the market has settled in its favour. */
export interface LivePosition {
  id: string;
  marketId: string;
  title: string;
  isYes: boolean;
  contracts: number;
  /** What it cost per contract, 0 to 1. */
  avg: number;
  /** What it is worth now, in dollars. */
  value: number;
  /** Gain or loss so far, in dollars. */
  pnl: number;
  claimable: boolean;
  /** What claiming pays, in dollars. */
  payout: number;
}

/** One live market opened on its own page: its question, odds, rules and the chance of YES over time. */
export interface LiveMarketDetail {
  event: LiveEvent;
  market: LiveMarket;
  rules: string;
  /** Seconds, 0 when unknown. */
  close: number;
  /** Open for trading. */
  open: boolean;
  /** The chance of YES over time: seconds and 0 to 1. Empty when the source has none. */
  history: { t: number; p: number }[];
}

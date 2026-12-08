/** One yes/no market inside a live event, with its price now. */
export interface LiveMarket {
  id: string;
  title: string;
  /** The chance of YES now, 0 to 1, from the price to buy YES. */
  yes: number;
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
  /** How many markets the event has in all. */
  marketCount: number;
}

/** Jupiter prices and volumes are in micro dollars. */
export const microToDollars = (n: number) => n / 1_000_000;

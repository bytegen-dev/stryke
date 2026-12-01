/** What the fumble engine passes around. Plain data, no network: the engine is pure so it can be tested on frozen real transactions. */

/** One swap of a token against the chain's money (SOL, ETH, BNB), by the wallet being scanned. */
export interface Trade {
  side: "buy" | "sell";
  mint: string;
  /** Tokens received (buy) or given up (sell), in whole tokens. */
  tokens: number;
  /** The chain's money spent (buy) or received (sell), after network fees and tips but not counting account rent. */
  amount: number;
  /** Set only while a trade paid in a stablecoin waits for its amount in the chain's money: the dollars paid or received. `amount` is 0 until then (see `inNative`). */
  usd?: number;
  /** Seconds since 1970. */
  time: number;
  signature: string;
  /** The router or exchange the history provider named, when it did. */
  source?: string;
}

/**
 * Tokens that reached the wallet with no swap against SOL or a stablecoin: a transfer from another wallet, an airdrop, a mint. They are not trades, so they
 * stay out of the buys and sells; they matter because the wallet may later sell them. Valued at the market price when they arrived (see scan.ts), they give
 * those sells a cost, the way an airdrop is treated for tax: its cost is what it was worth when it came.
 */
/** Money that arrived in a wallet with nothing bought: SOL (or the chain's own coin), or a stablecoin. */
export interface Deposit {
  /** The stablecoin's mint, or "native" for the chain's own coin. */
  mint: string;
  /** What arrived, in whole coins (SOL, or dollars for a stablecoin). */
  amount: number;
  /** Seconds since 1970. */
  time: number;
  signature: string;
}

export interface Receive {
  mint: string;
  /** Tokens received, in whole tokens. */
  tokens: number;
  /** Seconds since 1970. */
  time: number;
  signature: string;
}

/** Transactions the scan could not turn into a trade, by why. Reported so a wallet's numbers can say how much was left out. */
export interface Dropped {
  /** No token moved for this wallet (a plain transfer of the chain's money, a fee, a position change). */
  noTokenMove: number;
  /** More than one token moved (token to token, or a multi-leg route). Out of scope: a memecoin against the chain's money only. */
  multiToken: number;
  /** A token moved but the chain's money did not move the other way (a transfer, an airdrop, dust). */
  noSolLeg: number;
}

/**
 * What one chain read produced for a wallet: the trades and transfers in, and what could not be read as a trade. The raw transactions never leave the adapter, so the
 * engine (and this type) is the same whether the chain is read with Helius or with Alchemy.
 */
export interface ReadHistory {
  /** The wallet's swaps against the chain's money, oldest first. */
  trades: Trade[];
  /** Tokens that arrived with nothing paid, oldest first. */
  receives: Receive[];
  /** SOL or a stablecoin that arrived with nothing bought, oldest first. Solana only for now. */
  deposits?: Deposit[];
  dropped: Dropped;
  /** The newest transaction seen (a later check reads only what is newer). */
  newestSig: string | null;
  /** How many transactions were read (for "read N new transactions"). */
  count: number;
}

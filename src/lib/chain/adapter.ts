import type { ReadHistory } from "./types.ts";

/**
 * How the engine reads one chain. A chain is read through one of these (Helius for Solana, Alchemy for the EVM chains), and everything above it — the check, the rules, the
 * screens — works off the plain result (`ReadHistory`), so no raw transaction ever leaves the adapter and adding a chain means writing one adapter, not touching the engine.
 */

export interface ChainAdapter {
  /** The wallet's swaps and transfers in, and the newest transaction seen. With `untilSignature`, only what is newer than it. */
  history: (wallet: string, o: { untilSignature?: string }) => Promise<ReadHistory>;
  /** The wallet's balance of the chain's own coin (SOL, ETH, BNB), or null when it could not be read right now. */
  nativeBalance: (wallet: string) => Promise<number | null>;
  /** The wallet's stablecoins summed, in dollars, or null when it could not be read right now. */
  stableBalance: (wallet: string) => Promise<number | null>;
}

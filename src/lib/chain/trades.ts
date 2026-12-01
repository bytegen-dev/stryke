import type { Deposit, Dropped, Receive, Trade } from "./types.ts";

/**
 * Turns a wallet's transaction history (Helius "enhanced" transactions) into trades.
 *
 * It does not trust the provider's own swap summary: Helius leaves it out for swaps routed through some routers (Titan, for
 * one), so reading the summary alone drops a large share of real trades. Instead every transaction is read the same way, from
 * what changed in the wallet: its SOL balance, its wrapped-SOL balance, and the one other token that moved. Whatever router
 * did the work, the wallet either ended up with more of the token and less SOL (a buy) or the other way round (a sell).
 *
 * Known small errors, kept on purpose because they are cheap to explain: opening a token account costs about 0.002 SOL of rent
 * and closing one returns it, which shifts a trade's SOL by that much. Token amounts go through plain numbers, which is exact
 * far past any real memecoin supply.
 */

export const WSOL = "So11111111111111111111111111111111111111112";

/** Dollar stablecoins a coin can be paid for in (USDC and USDT). Each is worth one dollar, so its amount is the dollar price paid. */
export const STABLES = new Set(["EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB"]);

/** Below this much SOL moving, a transaction is not treated as a trade (it is rent, a tip or dust). */
export const MIN_NATIVE_MOVE = 0.001;

/** Below this many dollars of a stablecoin moving, a transaction is not treated as a trade. */
export const MIN_USD_MOVE = 0.1;
/** The least that counts as a deposit: below it is rent coming back or dust. */
export const MIN_DEPOSIT_NATIVE = 0.01;
export const MIN_DEPOSIT_USD = 1;

/** The parts of a Helius enhanced transaction the parser reads. */
export interface HeliusTx {
  signature: string;
  timestamp: number;
  feePayer: string;
  /** Lamports. */
  fee: number;
  source?: string;
  type?: string;
  accountData?: {
    account: string;
    /** Lamports. */
    nativeBalanceChange: number;
    tokenBalanceChanges?: { userAccount: string; mint: string; rawTokenAmount: { tokenAmount: string; decimals: number } }[];
  }[];
}

export interface ParsedHistory {
  trades: Trade[];
  /** SOL or a stablecoin that arrived with nothing bought, oldest first (a deposit). Solana only for now. */
  deposits?: Deposit[];
  /** Tokens that arrived with nothing paid in SOL or a stablecoin (transfers in, airdrops), oldest first. Not counted as dropped: they are used to give sells a cost. */
  receives: Receive[];
  dropped: Dropped;
}

export function parseTrades(wallet: string, txs: HeliusTx[]): ParsedHistory {
  const trades: Trade[] = [];
  const receives: Receive[] = [];
  const deposits: Deposit[] = [];
  const dropped: Dropped = { noTokenMove: 0, multiToken: 0, noSolLeg: 0 };

  for (const t of txs) {
    let lamports = 0;
    const moved = new Map<string, number>();
    for (const a of t.accountData ?? []) {
      if (a.account === wallet) lamports += a.nativeBalanceChange;
      for (const c of a.tokenBalanceChanges ?? []) {
        if (c.userAccount !== wallet) continue;
        const amount = Number(c.rawTokenAmount.tokenAmount) / 10 ** c.rawTokenAmount.decimals;
        moved.set(c.mint, (moved.get(c.mint) ?? 0) + amount);
      }
    }
    // The fee is the cost of sending, not part of the price paid for the token.
    if (t.feePayer === wallet) lamports += t.fee;
    const native = lamports / 1e9 + (moved.get(WSOL) ?? 0);
    moved.delete(WSOL);

    // Stablecoins are the money, not the coin: what the wallet moved of them is the dollar side of a swap.
    let usd = 0;
    let stable: { mint: string; gain: number } | null = null;
    for (const m of STABLES) {
      const gain = moved.get(m) ?? 0;
      usd += gain;
      if (gain > 0 && (!stable || gain > stable.gain)) stable = { mint: m, gain };
      moved.delete(m);
    }

    const tokens = [...moved].filter(([, d]) => d !== 0);
    if (tokens.length === 0) {
      // Money that came in and nothing was bought with it: a deposit. A little SOL is rent coming back or dust sent to a wallet, and is not one.
      if (stable && usd >= MIN_DEPOSIT_USD && Math.abs(native) < MIN_DEPOSIT_NATIVE) deposits.push({ mint: stable.mint, amount: stable.gain, time: t.timestamp, signature: t.signature });
      else if (native >= MIN_DEPOSIT_NATIVE && Math.abs(usd) < MIN_DEPOSIT_USD) deposits.push({ mint: "native", amount: native, time: t.timestamp, signature: t.signature });
      dropped.noTokenMove++;
      continue;
    }
    if (tokens.length > 1) {
      dropped.multiToken++;
      continue;
    }
    const [mint, delta] = tokens[0];
    const base = { mint, tokens: Math.abs(delta), time: t.timestamp, signature: t.signature, source: t.source };
    // The money side of the swap can be in SOL, in a stablecoin, or (rarely) both. A wallet that pays in USDC also moves a little SOL: account rent, a tip, a refund for a closed
    // account. That is not the price, so both legs are kept and `inNative` decides, once it knows the price of SOL, whether the SOL part is only that.
    const solLeg = delta < 0 ? native > MIN_NATIVE_MOVE : native < -MIN_NATIVE_MOVE;
    const usdLeg = delta < 0 ? usd > MIN_USD_MOVE : usd < -MIN_USD_MOVE;
    if (solLeg || usdLeg) {
      const side = delta < 0 ? "sell" : "buy";
      trades.push({ ...base, side, amount: solLeg ? Math.abs(native) : 0, ...(usdLeg ? { usd: Math.abs(usd) } : {}) });
    }
    // Tokens that arrived with no money paid: a transfer in or an airdrop. Kept, to give any sell of them a cost (valued when they arrived). Tokens that left, or a
    // move too small to count either way, are dropped as before.
    else if (delta > 0) receives.push({ mint, tokens: delta, time: t.timestamp, signature: t.signature });
    else dropped.noSolLeg++;
  }

  trades.sort((a, b) => a.time - b.time);
  receives.sort((a, b) => a.time - b.time);
  deposits.sort((a, b) => a.time - b.time);
  return { trades, receives, deposits, dropped };
}

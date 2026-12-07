import type { Receive, Trade } from "../chain/types.ts";
import { openPositions } from "../watch/positions.ts";

/**
 * The biggest holders of a token and what each paid for what it still holds, so the ones with the lowest entry (the most in profit, so the likeliest to sell) and the ones that
 * bought near today's price (who may defend it) can be told apart. Pure: the reading of each holder's trades is in lib/server/floorHolders.ts.
 *
 * Everything is in dollars: what the tokens still held cost, with each buy turned into dollars at SOL's price when it was made (a trade paid in a stablecoin already is in dollars). The
 * entry market cap is the entry price over today's, applied to the market cap now.
 */
export interface HolderRow {
  /** The wallet that owns the token account. */
  owner: string;
  /** The share of the supply it holds, in percent. */
  sharePercent: number;
  /** RugCheck flags it as an insider (linked to others, or tied to the token's launch). */
  insider: boolean;
  /**
   * "bought": what is held was bought on the chain and has a cost. "received": it all arrived free (a transfer, an airdrop). "unknown": no buy was found in what was read, so it came
   * from before the part of the history that was read, or the account is not a trader's (a pool, an exchange).
   */
  entry: "bought" | "received" | "unknown";
  /** The average price paid for what is still held, in dollars per token. Null unless the entry is known. */
  entryPriceUsd: number | null;
  /** The market cap at that price (today's market cap scaled by entry over price now). Null unless both are known. */
  entryMarketCapUsd: number | null;
  /** What is held now, in dollars at today's price. Null when the price is not known. */
  worthUsd: number | null;
  /** Everything it spent buying and everything it got selling this token, in dollars (the buys and sells that were read). Null unless it bought. */
  investedUsd: number | null;
  soldUsd: number | null;
  /** What it has made: what it holds now plus what it sold, minus what it spent, in dollars and as a percent of what it spent. Null unless it bought and the price is known. */
  profitUsd: number | null;
  profitPercent: number | null;
  /** Where today's price stands against the average entry, in percent (a holder up fourfold is 300). Null unless the entry is known. */
  gainPercent: number | null;
  /** When the holding began (seconds since 1970): the time of the oldest tokens still held. Null unless known. */
  since: number | null;
}

export interface HolderInput {
  owner: string;
  pct: number;
  insider: boolean;
}

/** One holder as a row, from the trades (their amounts already in dollars, see `tradesInUsd`) and transfers in that were read for its token account, and the token's price and market cap now. */
export function holderRow(h: HolderInput, mint: string, trades: Trade[], receives: Receive[], now: { priceUsd: number | null; marketCapUsd: number | null }): HolderRow {
  const base = { owner: h.owner, sharePercent: Math.round(h.pct * 100) / 100, insider: h.insider };
  const { positions } = openPositions(
    trades.filter((t) => t.mint === mint),
    receives.filter((r) => r.mint === mint),
  );
  const p = positions.find((x) => x.mint === mint);
  const none = { entryPriceUsd: null, entryMarketCapUsd: null, gainPercent: null, worthUsd: null, investedUsd: null, soldUsd: null, profitUsd: null, profitPercent: null };
  if (!p) return { ...base, ...none, entry: "unknown", since: null };
  const worth = now.priceUsd !== null && now.priceUsd > 0 ? p.tokens * now.priceUsd : null;
  if (p.free || !(p.cost > 0) || !(p.tokens > 0)) return { ...base, ...none, worthUsd: worth, entry: "received", since: p.openedAt };
  const sum = (side: "buy" | "sell") => trades.filter((t) => t.mint === mint && t.side === side && Number.isFinite(t.amount)).reduce((n, t) => n + t.amount, 0);
  const invested = sum("buy");
  const sold = sum("sell");
  const profit = worth !== null ? worth + sold - invested : null;
  const entry = p.cost / p.tokens;
  const priced = now.priceUsd !== null && now.priceUsd > 0 && entry > 0;
  const gain = priced ? Math.round((now.priceUsd! / entry - 1) * 1000) / 10 : null;
  const cap = priced && now.marketCapUsd !== null && now.marketCapUsd > 0 ? (now.marketCapUsd * entry) / now.priceUsd! : null;
  return { ...base, entryPriceUsd: entry, entryMarketCapUsd: cap, gainPercent: gain, worthUsd: worth, investedUsd: invested, soldUsd: sold, profitUsd: profit, profitPercent: profit !== null && invested > 0 ? Math.round((profit / invested) * 1000) / 10 : null, entry: "bought", since: p.openedAt };
}

/** Lowest entry first, which is the biggest gain first. Holders whose entry is not known follow, biggest holder first. */
export function orderRows(rows: HolderRow[]): HolderRow[] {
  return [...rows].sort((a, b) => {
    if (a.gainPercent === null || b.gainPercent === null) return a.gainPercent === b.gainPercent ? b.sharePercent - a.sharePercent : a.gainPercent === null ? 1 : -1;
    return b.gainPercent - a.gainPercent;
  });
}

/** Within this many percent of today's price either way, a holder bought near it. */
export const NEAR_PERCENT = 25;

/**
 * The trades with their amounts in dollars, so the cost of what is held is in dollars. A trade paid in SOL is worth that SOL at SOL's price when it happened; one paid in a stablecoin is
 * its dollars (with a SOL leg as well, the SOL is added unless it is under a tenth of the dollars: account rent or a tip, not the price). A trade whose SOL price is not known is left out.
 */
export function tradesInUsd(trades: Trade[], solUsdAt: (time: number) => number | null): Trade[] {
  const out: Trade[] = [];
  for (const t of trades) {
    const price = solUsdAt(t.time);
    const sol = price !== null && price > 0 ? t.amount * price : null;
    if (t.usd !== undefined) {
      const amount = sol === null ? (t.amount > 0 ? null : t.usd) : sol < t.usd * 0.1 ? t.usd : sol + t.usd;
      if (amount === null) continue;
      const { usd: _usd, ...rest } = t;
      out.push({ ...rest, amount });
    } else if (sol !== null) out.push({ ...t, amount: sol });
  }
  return out;
}

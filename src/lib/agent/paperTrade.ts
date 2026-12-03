import { shortMint } from "../format.ts";
import { isMint } from "../tokens/search.ts";
import { isPerpProposal, readPerpProposal, type PerpProposal } from "./perpTrade.ts";

/**
 * A paper trade the CoTrader suggests. It is only a suggestion: nothing is placed until the person reviews it in the chat and approves it in their own wallet, in the
 * same dialog as any paper trade, at the price of that moment. A CoTrader has no way to sign, send or place anything.
 */
export interface PaperProposal {
  side: "buy" | "sell";
  /** The token's mainnet address. */
  mint: string;
  /** For showing. */
  symbol: string;
  name: string;
  /** A buy: paper SOL to spend, as text. A sell: whole tokens to sell as text, or "all". */
  amount: string;
}

/** The most proposals one reply may carry, and the most a buy may spend (the paper account starts with 100 SOL). */
export const MAX_PROPOSALS = 3;
export const MAX_PROPOSED_BUY_SOL = 100;

export type Cleaned = { ok: true; proposal: PaperProposal } | { ok: false; error: string };

/** A proposal from what the model sent, or a plain sentence for the model saying what is wrong. Never throws. */
export function cleanProposal(input: unknown, known?: { name: string; symbol: string }): Cleaned {
  const a = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const side = a.side === "buy" || a.side === "sell" ? a.side : null;
  if (!side) return { ok: false, error: 'side must be "buy" or "sell".' };
  const mint = typeof a.mint === "string" ? a.mint.trim() : "";
  if (!isMint(mint)) return { ok: false, error: "Give the token's address (get_positions or get_token has it)." };

  let amount: string;
  if (side === "sell" && typeof a.amount === "string" && a.amount.trim().toLowerCase() === "all") amount = "all";
  else {
    const n = typeof a.amount === "number" ? a.amount : typeof a.amount === "string" ? Number(a.amount.trim()) : NaN;
    if (!Number.isFinite(n) || n <= 0) return { ok: false, error: side === "buy" ? "amount is the paper SOL to spend: a number above zero." : 'amount is how many tokens to sell: a number above zero, or "all".' };
    if (side === "buy" && n > MAX_PROPOSED_BUY_SOL) return { ok: false, error: `A paper buy is at most ${MAX_PROPOSED_BUY_SOL} SOL.` };
    // Written out in full (no exponent), to at most nine decimals, which is what a SOL amount can hold.
    amount = Number(n.toFixed(9)).toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: 9 });
    if (Number(amount) <= 0) return { ok: false, error: "That amount is too small." };
  }
  const symbol = known?.symbol || shortMint(mint);
  return { ok: true, proposal: { side, mint, symbol, name: known?.name || symbol, amount } };
}

/** Any trade a CoTrader can suggest: a paper spot trade, or a paper perps one (marked `kind: "perp"`). */
export type Proposal = PaperProposal | PerpProposal;

/** What a saved proposal must look like to be shown again: anything else in a stored message is left out. */
export function readProposals(value: unknown): Proposal[] {
  if (!Array.isArray(value)) return [];
  const out: Proposal[] = [];
  for (const v of value) {
    if (isPerpProposal(v)) {
      const perp = readPerpProposal(v);
      if (perp) out.push(perp);
      if (out.length >= MAX_PROPOSALS) break;
      continue;
    }
    const p = v as Partial<PaperProposal> | null;
    if (!p || typeof p.mint !== "string" || typeof p.amount !== "string" || (p.side !== "buy" && p.side !== "sell") || !isMint(p.mint)) continue;
    out.push({ side: p.side, mint: p.mint, symbol: typeof p.symbol === "string" ? p.symbol.slice(0, 24) : shortMint(p.mint), name: typeof p.name === "string" ? p.name.slice(0, 60) : "", amount: p.amount.slice(0, 24) });
    if (out.length >= MAX_PROPOSALS) break;
  }
  return out;
}

/** The line that says what a proposal is, for the card: "Buy 5 SOL of Bonk", "Sell all Bonk", "Sell 1,000 Bonk". */
export function describeProposal(p: PaperProposal): string {
  const token = p.name || p.symbol;
  if (p.side === "buy") return `Buy ${p.amount} SOL of ${token}`;
  return p.amount === "all" ? `Sell all ${token}` : `Sell ${Number(p.amount).toLocaleString("en-US", { maximumFractionDigits: 9 })} ${token}`;
}

/** What a finished paper trade was, for telling the person in the chat. */
export interface PaperTradeDone {
  side: "buy" | "sell";
  symbol: string;
  /** Whole tokens bought or sold, and the paper SOL spent or received. */
  tokens: number;
  sol: number;
  /** A sell whose P&L card comes with the message. */
  withCard?: boolean;
}

const num = (n: number) => (n >= 1000 ? n.toLocaleString("en-US", { maximumFractionDigits: 2 }) : n >= 1 ? Number(n.toFixed(4)).toString() : Number(n.toPrecision(3)).toString());

/** The line the CoTrader says once a paper trade it suggested has been made: "Done: bought 1,234 ANSEM for 2 SOL." */
export function tradeDoneMessage(d: PaperTradeDone): string {
  const what = d.side === "buy" ? `bought ${num(d.tokens)} ${d.symbol} for ${num(d.sol)} SOL` : `sold ${num(d.tokens)} ${d.symbol} for ${num(d.sol)} SOL`;
  return `${d.side === "buy" ? "Buy" : "Sell"} successful: ${what}, in your paper account. ${d.side === "sell" && d.withCard ? "Your P&L card is below, to share if you like." : "Anything else?"}`;
}

/**
 * What the tokens a sell took had cost, in paper SOL, and when the oldest of them was bought: a sell uses the oldest lots first (first in, first out), as the paper program
 * does. Null when the lots do not hold that many.
 */
export function soldCost(lots: { mint: string; tokenAmount: bigint; costLamports: bigint; openedAt: number }[], mint: string, tokensRaw: bigint): { costSol: number; openedAt: number } | null {
  const mine = lots.filter((l) => l.mint === mint && l.tokenAmount > 0n).sort((a, b) => a.openedAt - b.openedAt);
  let left = tokensRaw;
  let cost = 0n;
  for (const lot of mine) {
    if (left <= 0n) break;
    const take = left < lot.tokenAmount ? left : lot.tokenAmount;
    cost += (lot.costLamports * take) / lot.tokenAmount;
    left -= take;
  }
  if (left > 0n || mine.length === 0 || tokensRaw <= 0n) return null;
  return { costSol: Number(cost) / 1e9, openedAt: mine[0].openedAt };
}

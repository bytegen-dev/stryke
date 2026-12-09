import { shortMint } from "../format.ts";
import { isChainId, type ChainId } from "../chain/chains.ts";
import { isEvm, isMint } from "../tokens/search.ts";
import { isCopyProposal, readCopyProposal, type CopyProposal } from "./copyProposal.ts";
import { isStrikeProposal, readStrikeProposal, type StrikeProposal } from "./strikeProposal.ts";
import { isPerpProposal, readPerpProposal, type PerpProposal } from "./perpTrade.ts";
import { isPredictProposal, readPredictProposal, type PredictProposal } from "./predictProposal.ts";

/**
 * A demo trade the CoTrader suggests. It is only a suggestion: nothing is placed until the person reviews it in the chat and approves it in their own wallet, in the
 * same dialog as any demo trade, at the price of that moment. A CoTrader has no way to sign, send or place anything.
 */
export interface PaperProposal {
  side: "buy" | "sell";
  /** The token's mainnet address. */
  mint: string;
  /** The chain it trades on; left out for Solana. */
  chain?: ChainId;
  /** For showing. */
  symbol: string;
  name: string;
  /** A buy: dollars to spend, as text. A sell: whole tokens to sell as text, or "all". */
  amount: string;
}

/** The most proposals one reply may carry, and the most a buy may spend, in dollars (the demo account starts with $10,000). */
export const MAX_PROPOSALS = 3;
export const MAX_PROPOSED_BUY_USD = 10_000;

export type Cleaned = { ok: true; proposal: PaperProposal } | { ok: false; error: string };

/** A proposal from what the model sent, or a plain sentence for the model saying what is wrong. Never throws. */
export function cleanProposal(input: unknown, known?: { name: string; symbol: string }, chain: ChainId = "solana"): Cleaned {
  const a = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const side = a.side === "buy" || a.side === "sell" ? a.side : null;
  if (!side) return { ok: false, error: 'side must be "buy" or "sell".' };
  const mint = typeof a.mint === "string" ? a.mint.trim() : "";
  // A Solana address, or an 0x address on the chain it was found on.
  if (!isMint(mint) && !(isEvm(mint) && chain !== "solana")) return { ok: false, error: "Give the token's address (get_paper_account or get_token has it)." };

  let amount: string;
  if (side === "sell" && typeof a.amount === "string" && a.amount.trim().toLowerCase() === "all") amount = "all";
  else {
    const n = typeof a.amount === "number" ? a.amount : typeof a.amount === "string" ? Number(a.amount.trim()) : NaN;
    if (!Number.isFinite(n) || n <= 0) return { ok: false, error: side === "buy" ? "amount is the dollars to spend: a number above zero." : 'amount is how many tokens to sell: a number above zero, or "all".' };
    if (side === "buy" && n > MAX_PROPOSED_BUY_USD) return { ok: false, error: `A demo buy is at most $${MAX_PROPOSED_BUY_USD.toLocaleString("en-US")}.` };
    // Written out in full (no exponent): a buy to the cent, a sell to at most nine decimals.
    const places = side === "buy" ? 2 : 9;
    amount = Number(n.toFixed(places)).toLocaleString("en-US", { useGrouping: false, maximumFractionDigits: places });
    if (Number(amount) <= 0) return { ok: false, error: "That amount is too small." };
  }
  const symbol = known?.symbol || shortMint(mint);
  return { ok: true, proposal: { side, mint, ...(isMint(mint) ? {} : { chain }), symbol, name: known?.name || symbol, amount } };
}

/** Any suggestion a CoTrader can make: a demo spot trade, a perps order (marked `kind: "perp"`), or a change to copy trading (`kind: "copy"`). */
export type Proposal = PaperProposal | PerpProposal | CopyProposal | PredictProposal | StrikeProposal;

/** How one suggested trade ended: the person placed it, or closed its review without placing it. */
export type ProposalResult = "placed" | "declined";

/** What names a suggestion across a reload: its cleaned form as text, so the card, the review and the saved message agree on it. */
export const proposalKey = (p: unknown): string => JSON.stringify(readProposals([p])[0] ?? p);

/** The results saved for an answer's suggestions, one place for each of them (null while it is still waiting). Anything else in a stored value is left out. */
export function readResults(value: unknown, count: number): (ProposalResult | null)[] {
  const list = Array.isArray(value) ? value : [];
  return Array.from({ length: count }, (_, i) => (list[i] === "placed" || list[i] === "declined" ? list[i] : null));
}

/** What a saved proposal must look like to be shown again: anything else in a stored message is left out. */
export function readProposals(value: unknown): Proposal[] {
  if (!Array.isArray(value)) return [];
  const out: Proposal[] = [];
  for (const v of value) {
    if (isCopyProposal(v)) {
      const copy = readCopyProposal(v);
      if (copy) out.push(copy);
      if (out.length >= MAX_PROPOSALS) break;
      continue;
    }
    if (isPredictProposal(v)) {
      const predict = readPredictProposal(v);
      if (predict) out.push(predict);
      if (out.length >= MAX_PROPOSALS) break;
      continue;
    }
    if (isStrikeProposal(v)) {
      const strike = readStrikeProposal(v);
      if (strike) out.push(strike);
      if (out.length >= MAX_PROPOSALS) break;
      continue;
    }
    if (isPerpProposal(v)) {
      const perp = readPerpProposal(v);
      if (perp) out.push(perp);
      if (out.length >= MAX_PROPOSALS) break;
      continue;
    }
    const p = v as Partial<PaperProposal> | null;
    if (!p || typeof p.mint !== "string" || typeof p.amount !== "string" || (p.side !== "buy" && p.side !== "sell")) continue;
    const chain = typeof p.chain === "string" && isChainId(p.chain) && p.chain !== "solana" ? p.chain : null;
    if (!(chain ? isEvm(p.mint) : isMint(p.mint))) continue;
    out.push({ side: p.side, mint: p.mint, ...(chain ? { chain } : {}), symbol: typeof p.symbol === "string" ? p.symbol.slice(0, 24) : shortMint(p.mint), name: typeof p.name === "string" ? p.name.slice(0, 60) : "", amount: p.amount.slice(0, 24) });
    if (out.length >= MAX_PROPOSALS) break;
  }
  return out;
}

/** The line that says what a proposal is, for the card: "Buy $500 of Bonk", "Sell all Bonk", "Sell 1,000 Bonk". */
export function describeProposal(p: PaperProposal): string {
  const token = p.name || p.symbol;
  if (p.side === "buy") return `Buy $${Number(p.amount).toLocaleString("en-US", { maximumFractionDigits: 2 })} of ${token}`;
  return p.amount === "all" ? `Sell all ${token}` : `Sell ${Number(p.amount).toLocaleString("en-US", { maximumFractionDigits: 9 })} ${token}`;
}

/** What a finished demo trade was, for telling the person in the chat. */
export interface PaperTradeDone {
  side: "buy" | "sell";
  symbol: string;
  /** Whole tokens bought or sold, and the dollars spent or received. */
  tokens: number;
  usd: number;
  /** A sell whose P&L card comes with the message. */
  withCard?: boolean;
}

const usdText = (n: number) => `$${n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num = (n: number) => (n >= 1000 ? n.toLocaleString("en-US", { maximumFractionDigits: 2 }) : n >= 1 ? Number(n.toFixed(4)).toString() : Number(n.toPrecision(3)).toString());

/** The line the CoTrader says once a demo trade it suggested has been made: "Buy successful: bought 1,234 ANSEM for $200.00, in your demo account." */
export function tradeDoneMessage(d: PaperTradeDone): string {
  const what = d.side === "buy" ? `bought ${num(d.tokens)} ${d.symbol} for ${usdText(d.usd)}` : `sold ${num(d.tokens)} ${d.symbol} for ${usdText(d.usd)}`;
  return `${d.side === "buy" ? "Buy" : "Sell"} successful: ${what}, in your demo account. ${d.side === "sell" && d.withCard ? "Your P&L card is below, to share if you like." : "Anything else?"}`;
}

/** What the tokens a sell took had cost, in dollars, at the holding's average cost (as the program keeps it), and when it was first bought. Null when it holds fewer. */
export function soldCost(holdings: { mint: string; amount: bigint; cost: bigint; openedAt: number }[], mint: string, tokensRaw: bigint): { costUsd: number; openedAt: number } | null {
  const h = holdings.find((x) => x.mint === mint && x.amount > 0n);
  if (!h || tokensRaw <= 0n || tokensRaw > h.amount) return null;
  return { costUsd: Number((h.cost * tokensRaw) / h.amount) / 1e6, openedAt: h.openedAt };
}

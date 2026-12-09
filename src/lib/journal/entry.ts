import { isCopyProposal } from "../agent/copyProposal.ts";
import { isPerpProposal, type PerpProposal } from "../agent/perpTrade.ts";
import { describeProposal, proposalKey, type PaperProposal, type Proposal } from "../agent/paperTrade.ts";
import { isPredictProposal } from "../agent/predictProposal.ts";
import { isStrikeProposal } from "../agent/strikeProposal.ts";
import type { NewJournalEntry } from "./types.ts";

/** The longest reason kept with an entry. */
export const MAX_REASON = 500;

const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text);

/** The CoTrader's reasoning, shortened to something a row can show: the answer it gave with the suggestion, whitespace folded. */
export function reasonOf(reply: string): string {
  return clip(reply.replace(/\s+/g, " ").trim(), MAX_REASON);
}

/** The base coin of a Strike market: "BTC-USD" is BTC. */
const baseOf = (symbol: string) => symbol.split("-")[0] || symbol;

const money = (n: number) => `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;

function perpEntry(p: PerpProposal): Omit<NewJournalEntry, "accountId" | "agentId" | "reason" | "key" | "createdAt" | "informed" | "looked"> {
  // Closing a long is a bet that the price will not keep rising, and the other way round, so a close points the opposite way to the position it closes.
  const up = (p.side === "long") === (p.action === "open");
  return { kind: "perp", subject: p.market, chain: null, symbol: p.symbol, direction: up ? 1 : -1, action: p.action, summary: `${p.action === "open" ? "Open" : "Close"} ${p.side} ${p.symbol}${p.margin ? ` with ${money(p.margin)}` : ""}${p.leverage ? ` at ${p.leverage}x` : ""}`, sizeUsd: p.margin && p.leverage ? p.margin * p.leverage : (p.margin ?? null), leverage: p.leverage ?? null };
}

/**
 * The journal entries for the suggestions in one answer, one for each trade (a change to copy trading is not a trade, so it is not kept). `reply` is what the CoTrader said with
 * them, kept as the reason. Pure.
 */
export function entriesFromProposals(proposals: Proposal[], ctx: { accountId: string; agentId: string; reply: string; now: number; /** Whether it read the journal for this reply. */ recalled?: boolean; /** The tools it looked at for this reply. */ looked?: string[]; /** How many scored entries the journal held for a market then. */ scoredIn?: (market: string) => number }): NewJournalEntry[] {
  const out: NewJournalEntry[] = [];
  const base = { accountId: ctx.accountId, agentId: ctx.agentId, reason: reasonOf(ctx.reply), createdAt: ctx.now, looked: [...new Set(ctx.looked ?? [])].slice(0, 12) };
  const informed = (subject: string, symbol: string) => ctx.recalled === true && ((ctx.scoredIn?.(subject) ?? 0) > 0 || (ctx.scoredIn?.(symbol) ?? 0) > 0);
  for (const p of proposals) {
    const key = proposalKey(p);
    if (isCopyProposal(p)) continue;
    if (isPerpProposal(p)) { const e = perpEntry(p); out.push({ ...base, key, ...e, informed: informed(e.subject, e.symbol) }); }
    else if (isStrikeProposal(p)) {
      const up = (p.side === "long") === (p.action === "open");
      out.push({ ...base, key, kind: "strike", subject: baseOf(p.symbol), chain: p.net, symbol: baseOf(p.symbol), direction: up ? 1 : -1, action: p.action, summary: `${p.action === "open" ? "Open" : "Close"} ${p.side} ${baseOf(p.symbol)}${p.sizeUsd ? ` for ${money(p.sizeUsd)}` : ""}${p.leverage ? ` at ${p.leverage}x` : ""}`, sizeUsd: p.sizeUsd ?? null, leverage: p.leverage ?? null, informed: informed(baseOf(p.symbol), baseOf(p.symbol)) });
    } else if (isPredictProposal(p)) {
      out.push({ ...base, key, kind: "predict", subject: p.market, chain: null, symbol: p.question.slice(0, 80), direction: 0, action: "buy", summary: `Buy ${p.side.toUpperCase()} for ${money(p.amount)}: ${p.question.slice(0, 80)}`, sizeUsd: p.amount, leverage: null, informed: informed(p.market, p.question.slice(0, 80)) });
    } else {
      const s = p as PaperProposal;
      out.push({ ...base, key, kind: "spot", subject: s.mint, chain: s.chain ?? "solana", symbol: s.symbol, direction: s.side === "buy" ? 1 : -1, action: s.side, summary: describeProposal(s), sizeUsd: s.side === "buy" && Number.isFinite(Number(s.amount)) ? Number(s.amount) : null, leverage: null, informed: informed(s.mint, s.symbol) });
    }
  }
  return out;
}

import { shortMint } from "../format.ts";
import { tradeHistory } from "../watch/history.ts";
import { toPublic } from "../watch/public.ts";
import type { StoredAlert, Watch } from "../watch/types.ts";

/**
 * What the CoTrader can look at. Every tool only reads what the app has already stored for the signed-in account: there is no tool that trades, moves anything, changes a
 * rule or touches another account. Tool results are plain JSON text, kept short.
 */

export interface TokenName {
  name: string;
  symbol: string;
}

export interface ToolContext {
  /** The signed-in account's watches, and only those. */
  watches: Watch[];
  alerts: StoredAlert[];
  /** Names and tickers for token addresses; one it does not know is simply missing. */
  names: (mints: string[]) => Promise<Record<string, TokenName>>;
}

export interface ToolDefinition {
  name: string;
  description: string;
  input_schema: { type: "object"; properties: Record<string, unknown>; additionalProperties: false; required?: string[] };
}

const WALLET_PROP = { type: "string", description: "A wallet's id, address or the name the person gave it. Leave out for all wallets." };

export const TOOLS: ToolDefinition[] = [
  {
    name: "list_wallets",
    description: "The wallets the person is watching: name, address, the chain it is on, its balance of that chain's own coin and of its stablecoins, how many positions are open, profit and loss over 24 hours, 7 days and 30 days, today's result, when it was last synced, and the rules set for it.",
    input_schema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "get_positions",
    description: "Open positions: for each token, the tokens held, what they cost and are worth now (in the wallet's unit), the gain in percent, and when the position was opened.",
    input_schema: { type: "object", properties: { wallet: WALLET_PROP }, additionalProperties: false },
  },
  {
    name: "get_trades",
    description: "Recent trades, newest first: buys, sells (with what each made) and tokens received for nothing.",
    input_schema: { type: "object", properties: { wallet: WALLET_PROP, limit: { type: "integer", description: "How many rows, 1 to 25. Default 10." } }, additionalProperties: false },
  },
  {
    name: "get_alerts",
    description: "The latest alerts the person's rules have raised, newest first.",
    input_schema: { type: "object", properties: { limit: { type: "integer", description: "How many alerts, 1 to 25. Default 10." } }, additionalProperties: false },
  },
];

const MAX_RESULT_CHARS = 9000;
const iso = (seconds: number | null | undefined) => (seconds ? new Date(seconds * 1000).toISOString() : null);
const round = (n: number | null | undefined, digits = 4) => (n === null || n === undefined || !Number.isFinite(n) ? null : Number(n.toFixed(digits)));
const clampInt = (x: unknown, fallback: number) => (typeof x === "number" && Number.isFinite(x) ? Math.min(25, Math.max(1, Math.floor(x))) : fallback);

/** The watches a tool call is about: the one named by id, address or name, or all of them when none is named. */
export function pick(watches: Watch[], wallet: unknown): Watch[] {
  if (typeof wallet !== "string" || !wallet.trim()) return watches;
  const q = wallet.trim().toLowerCase();
  return watches.filter((w) => w.id.toLowerCase() === q || w.wallet.toLowerCase() === q || w.name.toLowerCase() === q);
}

const label = (w: Watch) => w.name || shortMint(w.wallet);

async function tokenLabels(ctx: ToolContext, mints: string[]): Promise<(mint: string) => { token: string; mint: string }> {
  const unique = [...new Set(mints)];
  const known = unique.length ? await ctx.names(unique).catch(() => ({}) as Record<string, TokenName>) : {};
  return (mint) => ({ token: known[mint] ? `${known[mint].name} (${known[mint].symbol})` : shortMint(mint), mint });
}

/** Runs one tool and returns what it found as JSON text. A tool that is unknown, or asked about a wallet that is not the account's, says so in the text instead of failing. */
export async function runTool(name: string, input: unknown, ctx: ToolContext): Promise<string> {
  const args = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const out = async (): Promise<unknown> => {
    if (name === "list_wallets") {
      return ctx.watches.map((w) => {
        const p = toPublic(w);
        return {
          wallet: label(w),
          address: w.wallet,
          chain: w.chain,
          unit: w.unit,
          native_balance: round(p.nativeBalance),
          stable_balance: round(p.stableBalance, 2),
          open_positions: p.view.length,
          profit_and_loss: { last_24h: round(p.pnl["24h"]), last_7d: round(p.pnl["7d"]), last_30d: round(p.pnl["30d"]) },
          result_today: round(p.resultToday),
          last_synced: iso(p.checkedAt),
          last_trade_or_transfer: iso(p.lastActivityAt),
          rules: p.rules,
        };
      });
    }
    if (name === "get_positions") {
      const ws = pick(ctx.watches, args.wallet);
      if (ws.length === 0) return { error: "No such wallet." };
      const tok = await tokenLabels(ctx, ws.flatMap((w) => w.view.map((v) => v.mint)));
      return ws.map((w) => ({ wallet: label(w), unit: w.unit, positions: w.view.map((v) => ({ ...tok(v.mint), tokens: round(v.tokens, 2), cost: round(v.cost), value: round(v.value), gain_percent: round(v.gainPct, 1), free_tokens: v.free, opened: iso(v.openedAt) })) }));
    }
    if (name === "get_trades") {
      const ws = pick(ctx.watches, args.wallet);
      if (ws.length === 0) return { error: "No such wallet." };
      const limit = clampInt(args.limit, 10);
      const rows = ws.map((w) => ({ w, rows: w.state ? tradeHistory(w.state.trades, w.state.receives, limit) : [] }));
      const tok = await tokenLabels(ctx, rows.flatMap((r) => r.rows.map((x) => x.mint)));
      return rows.map(({ w, rows: list }) => ({ wallet: label(w), unit: w.unit, trades: list.map((r) => ({ ...tok(r.mint), kind: r.kind, tokens: round(r.tokens, 2), amount: round(r.amount), made: round(r.result), time: iso(r.time) })) }));
    }
    if (name === "get_alerts") {
      const list = ctx.alerts.slice(0, clampInt(args.limit, 10));
      const tok = await tokenLabels(ctx, list.flatMap((a) => (a.mint ? [a.mint] : [])));
      return list.map((a) => ({ kind: a.kind, severity: a.severity, title: a.title, body: a.body, at: iso(a.at), ...(a.mint ? tok(a.mint) : {}) }));
    }
    return { error: `There is no tool called ${name}.` };
  };
  try {
    const text = JSON.stringify(await out());
    return text.length > MAX_RESULT_CHARS ? `${text.slice(0, MAX_RESULT_CHARS)}… (cut: ask for fewer rows or one wallet)` : text;
  } catch {
    return JSON.stringify({ error: "That could not be read right now." });
  }
}

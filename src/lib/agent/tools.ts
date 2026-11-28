import { shortMint } from "../format.ts";
import type { Rules } from "../cotrader/rules.ts";
import type { AgentScope } from "./profile.ts";
import { parseRules } from "../watch/rules.ts";
import { tradeHistory } from "../watch/history.ts";
import { toPublic } from "../watch/public.ts";
import type { StoredAlert, Watch } from "../watch/types.ts";
import { chainOf, isAddressFor } from "../chain/chains.ts";

/**
 * What the CoTrader can look at and propose. The read tools only read what the app has stored for the signed-in account.
 * The write tools do not change anything: they build an `AgentAction`, push it onto the context, and return a preview.
 * The page shows each action in a confirmation box, and only when the person presses Confirm does it happen.
 */

/** An action the CoTrader wants to take. The page shows it in a confirmation box before doing it. */
export type AgentAction =
  | { kind: "set_rules"; watchId: string; rules: Rules; label: string }
  | { kind: "add_watch"; wallet: string; chain: string; label: string }
  | { kind: "remove_watch"; watchId: string; label: string }
  | { kind: "transfer"; watchId: string; recipients: { to: string; amount: number }[]; mint?: string; decimals?: number; label: string }
  | { kind: "trade"; watchId: string; side: "buy" | "sell"; mint: string; amount: number; decimals?: number; label: string };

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
  /** What this CoTrader is allowed to propose. */
  scope: AgentScope;
  /** Actions the tools have proposed this turn; the page asks the person to confirm each. */
  actions: AgentAction[];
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
    description: "The wallets the person has added: name, address, whether each is watch-only or imported, the chain it is on, its balance of that chain's own coin and of its stablecoins, how many positions are open, profit and loss over 24 hours, 7 days and 30 days, today's result, when it was last synced, and the rules set for it.",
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
  {
    name: "set_rules",
    description: "Change a wallet's rules (stop, trims, give-back, daily target, daily loss). The person confirms the change before it is saved.",
    input_schema: {
      type: "object",
      properties: {
        wallet: WALLET_PROP,
        stopAlertPct: { type: "number", description: "Alert when a position is down this much from cost (percent, 1-100). Leave out to leave it as is." },
        giveBackPct: { type: "number", description: "Alert when a winning position gives back this share of its best gain (percent, 1-100)." },
        trims: { type: "array", description: "Sell levels: [{ atGainPct, sellPct }]. At each gain, sell that share.", items: { type: "object", properties: { atGainPct: { type: "number" }, sellPct: { type: "number" } } } },
        dailyTarget: { type: "number", description: "Alert when today's result reaches this profit." },
        dailyMaxLoss: { type: "number", description: "Alert when today's result falls to a loss of this much." },
      },
      additionalProperties: false,
      required: ["wallet"],
    },
  },
  {
    name: "add_watch",
    description: "Start watching a wallet. The person confirms before it is added.",
    input_schema: { type: "object", properties: { wallet: { type: "string", description: "The wallet address to watch." }, chain: { type: "string", description: "The chain id. Leave out for Solana." } }, additionalProperties: false, required: ["wallet"] },
  },
  {
    name: "remove_watch",
    description: "Stop watching a wallet and forget its alerts. The person confirms before it is removed.",
    input_schema: { type: "object", properties: { wallet: WALLET_PROP }, additionalProperties: false, required: ["wallet"] },
  },
  {
    name: "transfer",
    description: "Propose transferring native coin or any SPL token from a Solana wallet to one or more recipients in one transaction. Each recipient has its own amount. The person reviews and confirms in a box, then signs with their wallet. Ask for the source wallet, token, recipient addresses and each amount before calling this.",
    input_schema: {
      type: "object",
      properties: {
        wallet: WALLET_PROP,
        recipients: {
          type: "array",
          minItems: 1,
          maxItems: 5,
          items: {
            type: "object",
            properties: {
              to: { type: "string", description: "The recipient Solana address." },
              amount: { type: "number", description: "How much this recipient receives, in the token's own units." },
            },
            required: ["to", "amount"],
            additionalProperties: false,
          },
        },
        mint: { type: "string", description: "The token mint to send. Leave out for the chain's native coin (SOL)." },
        decimals: { type: "number", description: "The token's decimals. Leave out to detect them from the mint when possible." },
      },
      additionalProperties: false,
      required: ["wallet", "recipients"],
    },
  },
  {
    name: "trade",
    description: "Propose buying or selling a token on a wallet the person controls. The person confirms in a box, then signs with their wallet. Ask for the wallet, the side (buy or sell), the token, and the amount before calling this.",
    input_schema: {
      type: "object",
      properties: {
        wallet: WALLET_PROP,
        side: { type: "string", description: "buy or sell", enum: ["buy", "sell"] },
        mint: { type: "string", description: "The token mint to trade." },
        amount: { type: "number", description: "For a buy, how much SOL to spend; for a sell, how much of the token to sell." },
        decimals: { type: "number", description: "The token's decimals (only needed for sells; defaults to 6)." },
      },
      additionalProperties: false,
      required: ["wallet", "side", "mint", "amount"],
    },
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
          access: w.imported ? "imported; transactions still require wallet approval" : "watch-only; import before transfers or trades",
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
    if (name === "set_rules") {
      if (!ctx.scope.manageRules) return { error: "I'm not allowed to change rules for you. You can turn that on for me on the Agents screen." };
      const ws = pick(ctx.watches, args.wallet);
      if (ws.length === 0) return { error: "No such wallet." };
      const w = ws[0];
      const rules = parseRules({ stopAlertPct: args.stopAlertPct, giveBackPct: args.giveBackPct, trims: args.trims, dailyTarget: args.dailyTarget, dailyMaxLoss: args.dailyMaxLoss });
      const action: AgentAction = { kind: "set_rules", watchId: w.id, rules, label: `Change rules for ${label(w)}` };
      ctx.actions.push(action);
      return { proposed: action.label, rules };
    }
    if (name === "add_watch") {
      if (!ctx.scope.manageWatches) return { error: "I'm not allowed to add wallets for you. You can turn that on for me on the Agents screen." };
      const wallet = typeof args.wallet === "string" ? args.wallet.trim() : "";
      if (!wallet) return { error: "I need the wallet address to watch." };
      const chain = typeof args.chain === "string" && args.chain.trim() ? args.chain.trim() : "solana";
      const action: AgentAction = { kind: "add_watch", wallet, chain, label: `Start watching ${shortMint(wallet)}` };
      ctx.actions.push(action);
      return { proposed: action.label, wallet, chain };
    }
    if (name === "remove_watch") {
      if (!ctx.scope.manageWatches) return { error: "I'm not allowed to remove wallets for you. You can turn that on for me on the Agents screen." };
      const ws = pick(ctx.watches, args.wallet);
      if (ws.length === 0) return { error: "No such wallet." };
      const w = ws[0];
      const action: AgentAction = { kind: "remove_watch", watchId: w.id, label: `Stop watching ${label(w)}` };
      ctx.actions.push(action);
      return { proposed: action.label };
    }
    if (name === "transfer") {
      if (!ctx.scope.transfer) return { error: "I'm not allowed to move funds for you. You can turn that on for me on the Agents screen." };
      const ws = pick(ctx.watches, args.wallet);
      if (ws.length === 0) return { error: "No such wallet." };
      const w = ws[0];
      if (w.chain !== "solana") return { error: "Transfers are currently available from Solana wallets only." };
      if (!w.imported) return { error: "This wallet is watch-only. Import it from its wallet menu by signing a proof message before I can transfer funds." };
      const inputRecipients = Array.isArray(args.recipients) ? args.recipients : [];
      if (inputRecipients.length < 1 || inputRecipients.length > 5) return { error: "Choose between one and five transfer recipients." };
      const recipients = inputRecipients.map((item) => {
        const recipient = item && typeof item === "object" ? item as Record<string, unknown> : {};
        return {
          to: typeof recipient.to === "string" ? recipient.to.trim() : "",
          amount: typeof recipient.amount === "number" && Number.isFinite(recipient.amount) && recipient.amount > 0 ? recipient.amount : 0,
        };
      });
      if (recipients.some((recipient) => !isAddressFor("solana", recipient.to) || recipient.amount <= 0)) return { error: "Each recipient needs a valid Solana address and an amount greater than zero." };
      if (new Set(recipients.map((recipient) => recipient.to)).size !== recipients.length) return { error: "Each transfer recipient must be a different wallet address." };
      const mint = typeof args.mint === "string" && args.mint.trim() ? args.mint.trim() : undefined;
      const decimals = typeof args.decimals === "number" && Number.isFinite(args.decimals) && args.decimals >= 0 ? args.decimals : undefined;
      const amountTotal = recipients.reduce((sum, recipient) => sum + recipient.amount, 0);
      const asset = mint ? shortMint(mint) : chainOf(w.chain).native.symbol;
      const action: AgentAction = {
        kind: "transfer",
        watchId: w.id,
        recipients,
        mint,
        decimals,
        label: `Transfer ${amountTotal} ${asset} to ${recipients.length} wallet${recipients.length === 1 ? "" : "s"} from ${label(w)}`,
      };
      ctx.actions.push(action);
      return { proposed: action.label, from: w.wallet, recipients, mint: mint ?? "native" };
    }
    if (name === "trade") {
      if (!ctx.scope.trade) return { error: "I'm not allowed to trade for you. You can turn that on for me on the Agents screen." };
      const ws = pick(ctx.watches, args.wallet);
      if (ws.length === 0) return { error: "No such wallet." };
      const side = args.side === "buy" || args.side === "sell" ? args.side : null;
      const mint = typeof args.mint === "string" && args.mint.trim() ? args.mint.trim() : "";
      const amount = typeof args.amount === "number" && Number.isFinite(args.amount) && args.amount > 0 ? args.amount : 0;
      if (!side || !mint || !amount) return { error: "I need a side (buy or sell), a token, and an amount greater than zero." };
      const decimals = typeof args.decimals === "number" && Number.isFinite(args.decimals) && args.decimals >= 0 ? args.decimals : undefined;
      const w = ws[0];
      if (w.chain !== "solana") return { error: "Trades are currently available from Solana wallets only." };
      if (!w.imported) return { error: "This wallet is watch-only. Import it from its wallet menu by signing a proof message before I can trade." };
      const action: AgentAction = { kind: "trade", watchId: w.id, side, mint, amount, decimals, label: `${side === "buy" ? "Buy" : "Sell"} ${amount} of ${shortMint(mint)} on ${label(w)}` };
      ctx.actions.push(action);
      return { proposed: action.label, side, mint, amount };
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

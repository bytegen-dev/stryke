import { randomUUID } from "node:crypto";
import { ensureSchema } from "../db/schema.ts";
import type { Query } from "../db/query.ts";

/** A CoTrader's own Solana wallet: owned by the person, signed for by the app, and only within these limits. */
export interface AgentWallet {
  accountId: string;
  agentId: string;
  /** Privy's id for it, which signing is asked with. */
  walletId: string;
  address: string;
  maxOrderUsd: number;
  maxDayUsd: number;
  /** While true the CoTrader neither buys nor sells. The person can still withdraw. */
  stopped: boolean;
  createdAt: number;
}

/** One thing done from that wallet, kept whether it worked or not. */
export interface AgentTrade {
  id: string;
  accountId: string;
  agentId: string;
  at: number;
  kind: "buy" | "sell" | "withdraw" | "pay" | "open" | "close";
  mint: string;
  symbol: string;
  /** Dollars of USDC: spent on a buy, received from a sale, taken out by a withdrawal. */
  usd: number;
  tokens: number;
  signature: string | null;
  /** "pending" while it is being made, "sent" when it left but was not seen confirmed. */
  status: "pending" | "done" | "sent" | "failed";
  /** The network fee, in SOL. */
  feeSol: number | null;
  impactPct: number | null;
  error: string | null;
}

export type NewAgentTrade = Pick<AgentTrade, "accountId" | "agentId" | "at" | "kind" | "mint" | "symbol" | "usd">;
export type AgentTradeResult = Partial<Pick<AgentTrade, "usd" | "tokens" | "signature" | "status" | "feeSol" | "impactPct" | "error">>;

/** A trade still "pending" after this long was cut off half way: it may have gone through, so it is counted as sent. */
const STALE_MS = 120_000;
const DAY_MS = 86_400_000;
/** What counts against the day's limit: money going out to a buy, a payment or a new position. */
const SPENDS = ["buy", "pay", "open"];

export interface AgentWalletStore {
  get(accountId: string, agentId: string): Promise<AgentWallet | null>;
  /** Every wallet of an account, for guarding deletion and withdrawals. */
  all(accountId: string): Promise<AgentWallet[]>;
  create(wallet: AgentWallet): Promise<void>;
  update(accountId: string, agentId: string, patch: Partial<Pick<AgentWallet, "maxOrderUsd" | "maxDayUsd" | "stopped">>): Promise<void>;
  /**
   * Takes the wallet's one trading slot and the day's room for it, as one step: "busy" while another trade is being made, "day" when a buy would pass the daily limit.
   * The buys of the last 24 hours count, unless they failed.
   */
  reserve(trade: NewAgentTrade, maxDayUsd: number): Promise<{ ok: true; id: string } | { ok: false; why: "busy" | "day" }>;
  finish(id: string, result: AgentTradeResult): Promise<void>;
  list(accountId: string, agentId: string, limit: number): Promise<AgentTrade[]>;
  spentToday(agentId: string, now: number): Promise<number>;
}

const blank = { tokens: 0, signature: null, status: "pending" as const, feeSol: null, impactPct: null, error: null };

export function createMemoryAgentWalletStore(): AgentWalletStore {
  const wallets = new Map<string, AgentWallet>();
  const trades = new Map<string, AgentTrade>();
  const key = (a: string, g: string) => `${a}:${g}`;
  const spent = (agentId: string, now: number) => [...trades.values()].filter((t) => t.agentId === agentId && SPENDS.includes(t.kind) && t.status !== "failed" && t.at > now - DAY_MS).reduce((s, t) => s + t.usd, 0);
  return {
    async get(a, g) {
      const w = wallets.get(key(a, g));
      return w ? { ...w } : null;
    },
    async all(a) {
      return [...wallets.values()].filter((w) => w.accountId === a).map((w) => ({ ...w }));
    },
    async create(w) {
      if (!wallets.has(key(w.accountId, w.agentId))) wallets.set(key(w.accountId, w.agentId), { ...w });
    },
    async update(a, g, patch) {
      const w = wallets.get(key(a, g));
      if (w) Object.assign(w, patch);
    },
    async reserve(trade, maxDayUsd) {
      for (const t of trades.values()) if (t.agentId === trade.agentId && t.status === "pending" && t.at <= trade.at - STALE_MS) t.status = "sent";
      if ([...trades.values()].some((t) => t.agentId === trade.agentId && t.status === "pending")) return { ok: false, why: "busy" };
      if (SPENDS.includes(trade.kind) && spent(trade.agentId, trade.at) + trade.usd > maxDayUsd) return { ok: false, why: "day" };
      const id = randomUUID();
      trades.set(id, { ...trade, ...blank, id });
      return { ok: true, id };
    },
    async finish(id, result) {
      const t = trades.get(id);
      if (t) Object.assign(t, result);
    },
    async list(a, g, limit) {
      return [...trades.values()].filter((t) => t.accountId === a && t.agentId === g).sort((x, y) => y.at - x.at).slice(0, limit).map((t) => ({ ...t }));
    },
    async spentToday(agentId, now) {
      return spent(agentId, now);
    },
  };
}

type Row = Record<string, unknown>;
const toWallet = (r: Row): AgentWallet => ({ accountId: String(r.account_id), agentId: String(r.agent_id), walletId: String(r.wallet_id), address: String(r.address), maxOrderUsd: Number(r.max_order_usd), maxDayUsd: Number(r.max_day_usd), stopped: r.stopped === true, createdAt: Number(r.created_at) });
const toTrade = (r: Row): AgentTrade => ({ id: String(r.id), accountId: String(r.account_id), agentId: String(r.agent_id), at: Number(r.at), kind: r.kind as AgentTrade["kind"], mint: String(r.mint), symbol: String(r.symbol), usd: Number(r.usd), tokens: Number(r.tokens), signature: r.signature === null ? null : String(r.signature), status: r.status as AgentTrade["status"], feeSol: r.fee_sol === null ? null : Number(r.fee_sol), impactPct: r.impact_pct === null ? null : Number(r.impact_pct), error: r.error === null ? null : String(r.error) });

export function createSqlAgentWalletStore(query: Query): AgentWalletStore {
  const spent = async (agentId: string, now: number) => Number((await query(`SELECT COALESCE(SUM(usd), 0) AS total FROM agent_trades WHERE agent_id = $1 AND kind IN ('buy', 'pay', 'open') AND status <> 'failed' AND at > $2::bigint`, [agentId, now - DAY_MS]))[0].total);
  return {
    async get(a, g) {
      await ensureSchema(query);
      const rows = await query(`SELECT * FROM agent_wallets WHERE account_id = $1 AND agent_id = $2`, [a, g]);
      return rows.length ? toWallet(rows[0]) : null;
    },
    async all(a) {
      await ensureSchema(query);
      return (await query(`SELECT * FROM agent_wallets WHERE account_id = $1`, [a])).map(toWallet);
    },
    async create(w) {
      await ensureSchema(query);
      await query(`INSERT INTO agent_wallets (account_id, agent_id, wallet_id, address, max_order_usd, max_day_usd, stopped, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8) ON CONFLICT (account_id, agent_id) DO NOTHING`, [w.accountId, w.agentId, w.walletId, w.address, w.maxOrderUsd, w.maxDayUsd, w.stopped, w.createdAt]);
    },
    async update(a, g, patch) {
      await ensureSchema(query);
      await query(`UPDATE agent_wallets SET max_order_usd = COALESCE($3, max_order_usd), max_day_usd = COALESCE($4, max_day_usd), stopped = COALESCE($5, stopped) WHERE account_id = $1 AND agent_id = $2`, [a, g, patch.maxOrderUsd ?? null, patch.maxDayUsd ?? null, patch.stopped ?? null]);
    },
    async reserve(trade, maxDayUsd) {
      await ensureSchema(query);
      await query(`UPDATE agent_trades SET status = 'sent' WHERE agent_id = $1 AND status = 'pending' AND at <= $2::bigint`, [trade.agentId, trade.at - STALE_MS]);
      // The index allows one pending row per wallet, so two trades cannot both pass the daily check: the second is refused here, and the sum is read while the slot is held.
      const id = randomUUID();
      const rows = await query(`INSERT INTO agent_trades (id, account_id, agent_id, at, kind, mint, symbol, usd, status) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'pending') ON CONFLICT DO NOTHING RETURNING id`, [id, trade.accountId, trade.agentId, trade.at, trade.kind, trade.mint, trade.symbol, trade.usd]);
      if (!rows.length) return { ok: false, why: "busy" };
      if (SPENDS.includes(trade.kind) && (await spent(trade.agentId, trade.at)) > maxDayUsd) {
        await query(`DELETE FROM agent_trades WHERE id = $1`, [id]);
        return { ok: false, why: "day" };
      }
      return { ok: true, id };
    },
    async finish(id, r) {
      await query(`UPDATE agent_trades SET usd = COALESCE($2, usd), tokens = COALESCE($3, tokens), signature = COALESCE($4, signature), status = COALESCE($5, status), fee_sol = COALESCE($6, fee_sol), impact_pct = COALESCE($7, impact_pct), error = COALESCE($8, error) WHERE id = $1`, [id, r.usd ?? null, r.tokens ?? null, r.signature ?? null, r.status ?? null, r.feeSol ?? null, r.impactPct ?? null, r.error ?? null]);
    },
    async list(a, g, limit) {
      await ensureSchema(query);
      return (await query(`SELECT * FROM agent_trades WHERE account_id = $1 AND agent_id = $2 ORDER BY at DESC LIMIT ${Math.max(1, Math.trunc(limit))}`, [a, g])).map(toTrade);
    },
    async spentToday(agentId, now) {
      await ensureSchema(query);
      return spent(agentId, now);
    },
  };
}

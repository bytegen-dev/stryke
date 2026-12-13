import { randomUUID } from "node:crypto";
import type { Query } from "../db/query.ts";
import { ensureSchema } from "../db/schema.ts";
import { HORIZONS, type JournalEntry, type JournalKind, type JournalScore, type JournalStatus, type NewJournalEntry } from "./types.ts";

/** The most entries kept for one account: the newest. */
export const MAX_ENTRIES = 1_000;

export interface JournalListOptions {
  limit?: number;
  kind?: JournalKind;
  status?: JournalStatus;
}

export interface JournalStore {
  /** Keeps new entries as pending. */
  add(entries: NewJournalEntry[]): Promise<void>;
  /** Records what the person did with a suggestion: on the account's newest pending entry with that key. False when there is none. */
  answer(accountId: string, agentId: string, key: string, status: "taken" | "declined"): Promise<boolean>;
  /** The account's entries, newest first. */
  list(accountId: string, opts?: JournalListOptions): Promise<JournalEntry[]>;
  /** Entries with work to do, across accounts, oldest first: a pending one that has gone stale, or one with a score due. */
  due(nowMs: number, limit: number): Promise<JournalEntry[]>;
  /** Saves what a settle run learned about one entry. `status` is set when it changes (a stale pending one becomes skipped). */
  update(id: string, patch: { status?: JournalStatus; entryPrice?: number | null; scores?: JournalScore[] }): Promise<void>;
}

const cleanScores = (v: unknown): JournalScore[] => {
  if (!Array.isArray(v)) return [];
  return v.flatMap((s) => {
    const x = s as Partial<JournalScore> | null;
    if (!x || typeof x.horizon !== "number" || !(HORIZONS as readonly number[]).includes(x.horizon) || typeof x.at !== "number") return [];
    return [{ horizon: x.horizon, at: x.at, price: typeof x.price === "number" ? x.price : null, returnPct: typeof x.returnPct === "number" ? x.returnPct : null }];
  });
};

export function createMemoryJournalStore(): JournalStore {
  const rows = new Map<string, JournalEntry>();
  const mine = (accountId: string) => [...rows.values()].filter((e) => e.accountId === accountId).sort((a, b) => b.createdAt - a.createdAt);
  return {
    async add(entries) {
      for (const e of entries) rows.set(`${rows.size}-${randomUUID()}`, { ...e, id: randomUUID(), status: "pending", entryPrice: null, scores: [] });
      const accounts = new Set(entries.map((e) => e.accountId));
      for (const a of accounts) for (const old of mine(a).slice(MAX_ENTRIES)) for (const [k, v] of rows) if (v.id === old.id) rows.delete(k);
    },
    async answer(accountId, agentId, key, status) {
      const hit = mine(accountId).find((e) => e.agentId === agentId && e.key === key && e.status === "pending");
      if (!hit) return false;
      hit.status = status;
      return true;
    },
    async list(accountId, opts = {}) {
      return mine(accountId).filter((e) => (!opts.kind || e.kind === opts.kind) && (!opts.status || e.status === opts.status)).slice(0, opts.limit ?? 200).map((e) => ({ ...e, scores: [...e.scores] }));
    },
    async due(nowMs, limit) {
      return [...rows.values()]
        .filter((e) => (e.status === "pending" && e.createdAt + 3_600_000 <= nowMs) || (e.direction !== 0 && HORIZONS.some((h) => e.createdAt + h * 1000 <= nowMs && !e.scores.some((s) => s.horizon === h))))
        .sort((a, b) => a.createdAt - b.createdAt)
        .slice(0, limit)
        .map((e) => ({ ...e, scores: [...e.scores] }));
    },
    async update(id, patch) {
      const hit = [...rows.values()].find((e) => e.id === id);
      if (!hit) return;
      if (patch.status) hit.status = patch.status;
      if (patch.entryPrice !== undefined) hit.entryPrice = patch.entryPrice;
      if (patch.scores) hit.scores = patch.scores;
    },
  };
}

const COLUMNS = "id, account_id, agent_id, kind, subject, chain, symbol, direction, action, summary, size_usd, leverage, reason, status, pkey, informed, looked, entry_price, scores, (extract(epoch FROM created_at) * 1000)::bigint AS created";

const lookedOf = (v: unknown): string[] => {
  try {
    const list = JSON.parse(String(v ?? "[]")) as unknown;
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === "string").slice(0, 12) : [];
  } catch {
    return [];
  }
};

function toEntry(r: Record<string, unknown>): JournalEntry {
  let scores: JournalScore[] = [];
  try {
    scores = cleanScores(JSON.parse(String(r.scores)));
  } catch {
    /* a damaged row has no scores */
  }
  const num = (v: unknown) => (v === null || v === undefined ? null : Number(v));
  return {
    id: String(r.id), accountId: String(r.account_id), agentId: String(r.agent_id), kind: String(r.kind) as JournalKind, subject: String(r.subject), chain: r.chain === null ? null : String(r.chain), symbol: String(r.symbol),
    direction: Number(r.direction) === 1 ? 1 : Number(r.direction) === -1 ? -1 : 0, action: String(r.action) as JournalEntry["action"], summary: String(r.summary), sizeUsd: num(r.size_usd), leverage: num(r.leverage), reason: String(r.reason),
    status: String(r.status) as JournalStatus, key: String(r.pkey), informed: r.informed === true, looked: lookedOf(r.looked), entryPrice: num(r.entry_price), scores, createdAt: Number(r.created),
  };
}

export function createSqlJournalStore(query: Query): JournalStore {
  return {
    async add(entries) {
      await ensureSchema(query);
      for (const e of entries) {
        await query(
          `INSERT INTO journal_entries (id, account_id, agent_id, kind, subject, chain, symbol, direction, action, summary, size_usd, leverage, reason, pkey, informed, looked, created_at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, to_timestamp($17 / 1000.0))`,
          [randomUUID(), e.accountId, e.agentId, e.kind, e.subject, e.chain, e.symbol, e.direction, e.action, e.summary, e.sizeUsd, e.leverage, e.reason, e.key, e.informed, JSON.stringify(e.looked), e.createdAt],
        );
      }
      for (const a of new Set(entries.map((e) => e.accountId))) {
        await query(`DELETE FROM journal_entries WHERE account_id = $1 AND id NOT IN (SELECT id FROM journal_entries WHERE account_id = $1 ORDER BY created_at DESC LIMIT ${MAX_ENTRIES})`, [a]);
      }
    },
    async answer(accountId, agentId, key, status) {
      await ensureSchema(query);
      const rows = await query(`UPDATE journal_entries SET status = $4 WHERE id = (SELECT id FROM journal_entries WHERE account_id = $1 AND agent_id = $2 AND pkey = $3 AND status = 'pending' ORDER BY created_at DESC LIMIT 1) RETURNING id`, [accountId, agentId, key, status]);
      return rows.length > 0;
    },
    async list(accountId, opts = {}) {
      await ensureSchema(query);
      const where = ["account_id = $1"];
      const args: unknown[] = [accountId];
      if (opts.kind) where.push(`kind = $${args.push(opts.kind)}`);
      if (opts.status) where.push(`status = $${args.push(opts.status)}`);
      const limit = Math.min(Math.max(Math.trunc(opts.limit ?? 200), 1), MAX_ENTRIES);
      return (await query(`SELECT ${COLUMNS} FROM journal_entries WHERE ${where.join(" AND ")} ORDER BY created_at DESC LIMIT ${limit}`, args)).map(toEntry);
    },
    async due(nowMs, limit) {
      await ensureSchema(query);
      // Not worth working out in SQL which horizons are scored: take the entries old enough for the first horizon and not yet finished, and let the caller check.
      const rows = await query(
        `SELECT ${COLUMNS} FROM journal_entries WHERE (status = 'pending' AND created_at <= to_timestamp(($1::bigint - 3600000) / 1000.0)) OR (direction <> 0 AND created_at <= to_timestamp(($1::bigint - 3600000) / 1000.0) AND settled = false) ORDER BY created_at ASC LIMIT ${Math.max(1, Math.trunc(limit))}`,
        [nowMs],
      );
      return rows.map(toEntry);
    },
    async update(id, patch) {
      await ensureSchema(query);
      const sets: string[] = [];
      const args: unknown[] = [id];
      if (patch.status) sets.push(`status = $${args.push(patch.status)}`);
      if (patch.entryPrice !== undefined) sets.push(`entry_price = $${args.push(patch.entryPrice)}`);
      if (patch.scores) {
        sets.push(`scores = $${args.push(JSON.stringify(patch.scores))}`);
        // Finished when every horizon has a score: it is then left out of what is due.
        sets.push(`settled = ${patch.scores.length >= HORIZONS.length ? "true" : "false"}`);
      }
      if (sets.length) await query(`UPDATE journal_entries SET ${sets.join(", ")} WHERE id = $1`, args);
    },
  };
}

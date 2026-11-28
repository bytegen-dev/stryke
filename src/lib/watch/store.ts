import { randomUUID } from "node:crypto";
import type { ChainId } from "../chain/chains.ts";
import type { Alert, Memory, Rules, Unit } from "../cotrader/rules.ts";
import type { Query } from "../db/query.ts";
import { ensureSchema } from "../db/schema.ts";
import type { StoredAlert, Watch } from "./types.ts";

/**
 * Watched wallets and the alerts they raise. There is a version in memory (local runs without a database) and one on Postgres, which keep the same rules and run the
 * same tests: an account watches a (chain, address) once, at most three wallets in all, and the same alert is never stored twice.
 */

export const MAX_WATCHES = 3;

export const EMPTY_MEMORY: Memory = { positions: {}, day: null };

export type WatchPatch = Partial<Pick<Watch, "name" | "imported" | "rules" | "state" | "memory" | "view" | "resultToday" | "utcOffsetMinutes">>;

export interface WatchStore {
  /** Starts watching a wallet on a chain. Refused when the account already watches that (chain, address), or already watches the most it may. */
  add(accountId: string, chain: ChainId, wallet: string, rules: Rules, unit: Unit, imported?: boolean): Promise<{ ok: true; watch: Watch } | { ok: false; reason: "exists" | "limit" }>;
  list(accountId: string): Promise<Watch[]>;
  /** One of the account's watches. Another account's watch is never returned. */
  get(accountId: string, id: string): Promise<Watch | null>;
  update(accountId: string, id: string, patch: WatchPatch): Promise<void>;
  /** Stops watching, and forgets the wallet's alerts. True when there was such a watch. */
  remove(accountId: string, id: string): Promise<boolean>;
  /** Stores alerts, skipping any whose key is already stored for the account. Returns the ones that were new. */
  addAlerts(accountId: string, watchId: string, alerts: Alert[]): Promise<Alert[]>;
  /** The newest alerts first. */
  listAlerts(accountId: string, limit: number): Promise<StoredAlert[]>;
  /** Across all accounts: watches never checked, or last checked before `before` (seconds), the longest-waiting first. For the scheduler. */
  due(before: number, limit: number): Promise<Watch[]>;
  /** Across all accounts: the watches of any of these wallets on one chain. For a webhook that says a wallet has something new. */
  byChainWallets(chain: ChainId, wallets: string[]): Promise<Watch[]>;
  /** Across all accounts: every wallet being watched on one chain, once each. For telling a chain's webhook service which wallets to send events for. */
  walletsOn(chain: ChainId): Promise<string[]>;
}

const clone = <T>(x: T): T => structuredClone(x);

export function createMemoryWatchStore(now: () => number = () => Math.floor(Date.now() / 1000)): WatchStore {
  const watches = new Map<string, Watch>();
  const alerts: StoredAlert[] = [];
  let nextAlertId = 1;
  return {
    async add(accountId, chain, wallet, rules, unit, imported = false) {
      const mine = [...watches.values()].filter((w) => w.accountId === accountId);
      if (mine.some((w) => w.wallet === wallet && w.chain === chain)) return { ok: false, reason: "exists" };
      if (mine.length >= MAX_WATCHES) return { ok: false, reason: "limit" };
      const watch: Watch = { id: `watch_${randomUUID()}`, accountId, chain, wallet, name: "", imported, unit, rules: clone(rules), state: null, memory: clone(EMPTY_MEMORY), view: [], resultToday: 0, utcOffsetMinutes: 0, createdAt: now() };
      watches.set(watch.id, watch);
      return { ok: true, watch: clone(watch) };
    },
    async list(accountId) {
      return [...watches.values()].filter((w) => w.accountId === accountId).sort((a, b) => a.createdAt - b.createdAt).map(clone);
    },
    async get(accountId, id) {
      const w = watches.get(id);
      return w && w.accountId === accountId ? clone(w) : null;
    },
    async update(accountId, id, patch) {
      const w = watches.get(id);
      if (!w || w.accountId !== accountId) return;
      Object.assign(w, clone(patch));
    },
    async remove(accountId, id) {
      const w = watches.get(id);
      if (!w || w.accountId !== accountId) return false;
      watches.delete(id);
      for (let i = alerts.length - 1; i >= 0; i--) if (alerts[i].watchId === id) alerts.splice(i, 1);
      return true;
    },
    async addAlerts(accountId, watchId, list) {
      const fresh: Alert[] = [];
      for (const a of list) {
        if (alerts.some((x) => x.accountId === accountId && x.key === a.key)) continue;
        alerts.push({ ...clone(a), id: nextAlertId++, accountId, watchId, read: false });
        fresh.push(a);
      }
      return fresh;
    },
    async listAlerts(accountId, limit) {
      return alerts.filter((a) => a.accountId === accountId).sort((a, b) => b.id - a.id).slice(0, limit).map(clone);
    },
    async due(before, limit) {
      const checked = (w: Watch) => w.state?.checkedAt ?? 0;
      return [...watches.values()].filter((w) => w.state === null || w.state.checkedAt < before).sort((a, b) => checked(a) - checked(b)).slice(0, limit).map(clone);
    },
    async byChainWallets(chain, wallets) {
      const set = new Set(wallets);
      return [...watches.values()].filter((w) => w.chain === chain && set.has(w.wallet)).map(clone);
    },
    async walletsOn(chain) {
      return [...new Set([...watches.values()].filter((w) => w.chain === chain).map((w) => w.wallet))];
    },
  };
}

/** A jsonb column as the driver returns it: already parsed, or text. */
function json<T>(v: unknown): T {
  return (typeof v === "string" ? JSON.parse(v) : v) as T;
}

const toWatch = (r: Record<string, unknown>): Watch => ({
  id: String(r.id),
  accountId: String(r.account_id),
  chain: String(r.chain) as ChainId,
  wallet: String(r.wallet),
  name: r.name == null ? "" : String(r.name),
  imported: r.imported === true || r.imported === "true",
  unit: String(r.unit) as Unit,
  rules: json<Rules>(r.rules),
  state: r.state == null ? null : json<Watch["state"]>(r.state),
  memory: json<Memory>(r.memory),
  view: json<Watch["view"]>(r.view),
  resultToday: Number(r.result_today),
  utcOffsetMinutes: Number(r.utc_offset),
  createdAt: Math.floor((r.created_at instanceof Date ? r.created_at : new Date(String(r.created_at))).getTime() / 1000),
});

const WATCH_COLUMNS = "id, account_id, chain, wallet, name, imported, unit, rules, state, memory, view, result_today, utc_offset, created_at";

export function createSqlWatchStore(query: Query): WatchStore {
  return {
    async add(accountId, chain, wallet, rules, unit, imported = false) {
      await ensureSchema(query);
      const id = `watch_${randomUUID()}`;
      // The count and the insert are one statement, so two at once cannot both slip under the limit.
      const rows = await query(
        `INSERT INTO watched_wallets (id, account_id, chain, wallet, unit, rules, memory, imported)
         SELECT $1::text, $2::text, $3::text, $4::text, $5::text, $6::jsonb, $7::jsonb, $8::boolean
         WHERE (SELECT count(*) FROM watched_wallets WHERE account_id = $2::text) < $9::integer
         ON CONFLICT (account_id, chain, wallet) DO NOTHING
         RETURNING ${WATCH_COLUMNS}`,
        [id, accountId, chain, wallet, unit, JSON.stringify(rules), JSON.stringify(EMPTY_MEMORY), imported, MAX_WATCHES],
      );
      if (rows.length) return { ok: true, watch: toWatch(rows[0]) };
      const exists = await query(`SELECT 1 FROM watched_wallets WHERE account_id = $1 AND chain = $2 AND wallet = $3`, [accountId, chain, wallet]);
      return { ok: false, reason: exists.length ? "exists" : "limit" };
    },
    async list(accountId) {
      await ensureSchema(query);
      return (await query(`SELECT ${WATCH_COLUMNS} FROM watched_wallets WHERE account_id = $1 ORDER BY created_at, id`, [accountId])).map(toWatch);
    },
    async get(accountId, id) {
      await ensureSchema(query);
      const rows = await query(`SELECT ${WATCH_COLUMNS} FROM watched_wallets WHERE account_id = $1 AND id = $2`, [accountId, id]);
      return rows.length ? toWatch(rows[0]) : null;
    },
    async update(accountId, id, patch) {
      await ensureSchema(query);
      const sets: string[] = [];
      const params: unknown[] = [accountId, id];
      const set = (column: string, value: unknown, cast: string) => {
        params.push(value);
        sets.push(`${column} = $${params.length}${cast}`);
      };
      if (patch.name !== undefined) set("name", patch.name, "::text");
      if (patch.imported !== undefined) set("imported", patch.imported, "::boolean");
      if (patch.rules !== undefined) set("rules", JSON.stringify(patch.rules), "::jsonb");
      if (patch.state !== undefined) set("state", JSON.stringify(patch.state), "::jsonb");
      if (patch.memory !== undefined) set("memory", JSON.stringify(patch.memory), "::jsonb");
      if (patch.view !== undefined) set("view", JSON.stringify(patch.view), "::jsonb");
      if (patch.resultToday !== undefined) set("result_today", patch.resultToday, "::double precision");
      if (patch.utcOffsetMinutes !== undefined) set("utc_offset", patch.utcOffsetMinutes, "::integer");
      if (sets.length === 0) return;
      await query(`UPDATE watched_wallets SET ${sets.join(", ")} WHERE account_id = $1 AND id = $2`, params);
    },
    async remove(accountId, id) {
      await ensureSchema(query);
      const rows = await query(`DELETE FROM watched_wallets WHERE account_id = $1 AND id = $2 RETURNING id`, [accountId, id]);
      return rows.length > 0;
    },
    async addAlerts(accountId, watchId, list) {
      await ensureSchema(query);
      const fresh: Alert[] = [];
      for (const a of list) {
        const rows = await query(
          `INSERT INTO alerts (account_id, watch_id, key, kind, severity, title, body, mint, at) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           ON CONFLICT (account_id, key) DO NOTHING RETURNING id`,
          [accountId, watchId, a.key, a.kind, a.severity, a.title, a.body, a.mint ?? null, a.at],
        );
        if (rows.length) fresh.push(a);
      }
      return fresh;
    },
    async listAlerts(accountId, limit) {
      await ensureSchema(query);
      const rows = await query(`SELECT id, account_id, watch_id, key, kind, severity, title, body, mint, at, read FROM alerts WHERE account_id = $1 ORDER BY id DESC LIMIT $2`, [accountId, limit]);
      return rows.map((r) => ({ id: Number(r.id), accountId: String(r.account_id), watchId: String(r.watch_id), key: String(r.key), kind: String(r.kind) as StoredAlert["kind"], severity: String(r.severity) as StoredAlert["severity"], title: String(r.title), body: String(r.body), mint: r.mint == null ? undefined : String(r.mint), at: Number(r.at), read: Boolean(r.read) }));
    },
    async due(before, limit) {
      await ensureSchema(query);
      const rows = await query(
        `SELECT ${WATCH_COLUMNS} FROM watched_wallets
         WHERE state IS NULL OR (state->>'checkedAt')::bigint < $1::bigint
         ORDER BY COALESCE((state->>'checkedAt')::bigint, 0), created_at LIMIT $2::integer`,
        [before, limit],
      );
      return rows.map(toWatch);
    },
    async byChainWallets(chain, wallets) {
      if (wallets.length === 0) return [];
      await ensureSchema(query);
      return (await query(`SELECT ${WATCH_COLUMNS} FROM watched_wallets WHERE chain = $1::text AND wallet = ANY($2::text[])`, [chain, wallets])).map(toWatch);
    },
    async walletsOn(chain) {
      await ensureSchema(query);
      return (await query(`SELECT DISTINCT wallet FROM watched_wallets WHERE chain = $1::text ORDER BY wallet`, [chain])).map((r) => String(r.wallet));
    },
  };
}

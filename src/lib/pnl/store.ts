import { randomUUID } from "node:crypto";
import type { Query } from "../db/query.ts";
import { ensureSchema } from "../db/schema.ts";
import { MAX_BACKGROUNDS, type BackgroundMeta } from "./limits.ts";

export { BACKGROUND_TYPES, MAX_BACKGROUND_BYTES, MAX_BACKGROUNDS, type BackgroundMeta } from "./limits.ts";

export interface PnlStore {
  /** The account's backgrounds, the one used last first. */
  list(accountId: string): Promise<BackgroundMeta[]>;
  get(accountId: string, id: string): Promise<{ meta: BackgroundMeta; bytes: Uint8Array } | null>;
  /** Keeps a new one and makes it the one used last. Drops the one used longest ago when the account is at its limit. */
  add(accountId: string, file: { name: string; mime: string; bytes: Uint8Array }): Promise<BackgroundMeta>;
  /** Makes it the one used last. False when the account has no such one. */
  use(accountId: string, id: string): Promise<boolean>;
  remove(accountId: string, id: string): Promise<boolean>;
}

/** A file name safe to keep: no path, no control characters, not long. */
export const cleanName = (name: unknown): string => (typeof name === "string" ? name.replace(/[\u0000-\u001f\u007f/\\]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 80) : "") || "Background";

export function createMemoryPnlStore(): PnlStore {
  const rows = new Map<string, { accountId: string; meta: BackgroundMeta; bytes: Uint8Array }>();
  const mine = (accountId: string) => [...rows.values()].filter((r) => r.accountId === accountId).sort((a, b) => b.meta.lastUsedAt - a.meta.lastUsedAt);
  let clock = 0;
  return {
    async list(accountId) {
      return mine(accountId).map((r) => r.meta);
    },
    async get(accountId, id) {
      const r = rows.get(id);
      return r && r.accountId === accountId ? { meta: r.meta, bytes: r.bytes } : null;
    },
    async add(accountId, file) {
      for (const old of mine(accountId).slice(MAX_BACKGROUNDS - 1)) rows.delete(old.meta.id);
      const meta: BackgroundMeta = { id: randomUUID(), name: cleanName(file.name), mime: file.mime, size: file.bytes.byteLength, lastUsedAt: ++clock };
      rows.set(meta.id, { accountId, meta, bytes: file.bytes });
      return meta;
    },
    async use(accountId, id) {
      const r = rows.get(id);
      if (!r || r.accountId !== accountId) return false;
      r.meta = { ...r.meta, lastUsedAt: ++clock };
      return true;
    },
    async remove(accountId, id) {
      const r = rows.get(id);
      if (!r || r.accountId !== accountId) return false;
      return rows.delete(id);
    },
  };
}

const COLUMNS = "id, name, mime, size, (extract(epoch FROM last_used_at) * 1000)::bigint AS used";
const toMeta = (r: Record<string, unknown>): BackgroundMeta => ({ id: String(r.id), name: String(r.name), mime: String(r.mime), size: Number(r.size), lastUsedAt: Number(r.used) });

export function createSqlPnlStore(query: Query): PnlStore {
  return {
    async list(accountId) {
      await ensureSchema(query);
      return (await query(`SELECT ${COLUMNS} FROM pnl_backgrounds WHERE account_id = $1 ORDER BY last_used_at DESC, id`, [accountId])).map(toMeta);
    },
    async get(accountId, id) {
      await ensureSchema(query);
      const rows = await query(`SELECT ${COLUMNS}, encode(data, 'base64') AS b64 FROM pnl_backgrounds WHERE account_id = $1 AND id = $2`, [accountId, id]);
      return rows[0] ? { meta: toMeta(rows[0]), bytes: Uint8Array.from(Buffer.from(String(rows[0].b64), "base64")) } : null;
    },
    async add(accountId, file) {
      await ensureSchema(query);
      // The ones used longest ago go, to leave room for this one.
      await query(`DELETE FROM pnl_backgrounds WHERE account_id = $1 AND id NOT IN (SELECT id FROM pnl_backgrounds WHERE account_id = $1 ORDER BY last_used_at DESC LIMIT $2)`, [accountId, MAX_BACKGROUNDS - 1]);
      const rows = await query(`INSERT INTO pnl_backgrounds (id, account_id, name, mime, size, data) VALUES ($1, $2, $3, $4, $5, decode($6, 'base64')) RETURNING ${COLUMNS}`, [randomUUID(), accountId, cleanName(file.name), file.mime, file.bytes.byteLength, Buffer.from(file.bytes).toString("base64")]);
      return toMeta(rows[0]);
    },
    async use(accountId, id) {
      await ensureSchema(query);
      return (await query(`UPDATE pnl_backgrounds SET last_used_at = now() WHERE account_id = $1 AND id = $2 RETURNING id`, [accountId, id])).length > 0;
    },
    async remove(accountId, id) {
      await ensureSchema(query);
      return (await query(`DELETE FROM pnl_backgrounds WHERE account_id = $1 AND id = $2 RETURNING id`, [accountId, id])).length > 0;
    },
  };
}

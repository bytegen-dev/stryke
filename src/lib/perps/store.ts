import type { Query } from "../db/query.ts";
import { ensureSchema } from "../db/schema.ts";
import { newAccount, parseAccount, type PaperPerpsAccount } from "./paper.ts";

/**
 * Where each account's paper perps account is kept. A change is read, worked out and written as one step that only lands if nobody else changed the account in between
 * (a version number); otherwise it is worked out again from the new state. So a close and a stop firing at the same moment cannot both spend the same position.
 */
export interface PaperPerpsStore {
  /** The account's paper perps account, or a new one (not stored until it is first changed). */
  get(accountId: string, now: number): Promise<PaperPerpsAccount>;
  /**
   * Changes it: `change` gets the current account and returns the new one, or null to leave it as it is. It may be called more than once when changes race, so it must
   * not do anything but work out the new account. Returns what was stored, or the account unchanged.
   */
  update<T>(accountId: string, now: number, change: (acc: PaperPerpsAccount) => { account: PaperPerpsAccount; result: T } | null): Promise<{ account: PaperPerpsAccount; result: T | null }>;
  /** Accounts with an open position, the ones settled longest ago first, at most `limit`. */
  withOpenPositions(limit: number): Promise<string[]>;
  /** Moves the account kept under `from` to `to`, when there is one under `from` and none under `to` yet. True when it moved. */
  move(from: string, to: string): Promise<boolean>;
}

const MAX_TRIES = 5;

export function createMemoryPaperPerpsStore(): PaperPerpsStore {
  const rows = new Map<string, { account: PaperPerpsAccount; at: number }>();
  let clock = 0;
  return {
    async get(accountId, now) {
      return structuredClone(rows.get(accountId)?.account ?? newAccount(now));
    },
    async update(accountId, now, change) {
      const current = structuredClone(rows.get(accountId)?.account ?? newAccount(now));
      const out = change(current);
      if (!out) return { account: current, result: null };
      rows.set(accountId, { account: structuredClone(out.account), at: ++clock });
      return out;
    },
    async withOpenPositions(limit) {
      return [...rows.entries()]
        .filter(([, r]) => r.account.positions.length > 0)
        .sort((a, b) => a[1].at - b[1].at)
        .slice(0, limit)
        .map(([id]) => id);
    },
    async move(from, to) {
      const row = rows.get(from);
      if (!row || rows.has(to)) return false;
      rows.set(to, row);
      rows.delete(from);
      return true;
    },
  };
}

export function createSqlPaperPerpsStore(query: Query): PaperPerpsStore {
  async function read(accountId: string, now: number): Promise<{ account: PaperPerpsAccount; version: number }> {
    const rows = await query(`SELECT state, version FROM paper_perps WHERE account_id = $1`, [accountId]);
    if (!rows[0]) return { account: newAccount(now), version: 0 };
    let parsed: PaperPerpsAccount | null = null;
    try {
      parsed = parseAccount(JSON.parse(String(rows[0].state)));
    } catch {
      parsed = null;
    }
    return { account: parsed ?? newAccount(now), version: Number(rows[0].version) };
  }
  return {
    async get(accountId, now) {
      await ensureSchema(query);
      return (await read(accountId, now)).account;
    },
    async update(accountId, now, change) {
      await ensureSchema(query);
      for (let attempt = 0; attempt < MAX_TRIES; attempt++) {
        const { account, version } = await read(accountId, now);
        const out = change(account);
        if (!out) return { account, result: null };
        const state = JSON.stringify(out.account);
        const open = out.account.positions.length;
        const written =
          version === 0
            ? await query(`INSERT INTO paper_perps (account_id, state, version, open_positions) VALUES ($1, $2, 1, $3) ON CONFLICT (account_id) DO NOTHING RETURNING version`, [accountId, state, open])
            : await query(`UPDATE paper_perps SET state = $2, version = version + 1, open_positions = $3, updated_at = now() WHERE account_id = $1 AND version = $4 RETURNING version`, [accountId, state, open, version]);
        if (written.length > 0) return out;
      }
      throw new Error("paper perps account kept changing");
    },
    async withOpenPositions(limit) {
      await ensureSchema(query);
      return (await query(`SELECT account_id FROM paper_perps WHERE open_positions > 0 ORDER BY updated_at LIMIT $1`, [limit])).map((r) => String(r.account_id));
    },
    async move(from, to) {
      await ensureSchema(query);
      const moved = await query(`UPDATE paper_perps SET account_id = $2, updated_at = now() WHERE account_id = $1 AND NOT EXISTS (SELECT 1 FROM paper_perps WHERE account_id = $2) RETURNING account_id`, [from, to]);
      return moved.length > 0;
    },
  };
}

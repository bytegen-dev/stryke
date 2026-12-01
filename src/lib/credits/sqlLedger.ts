import { randomUUID } from "node:crypto";
import { ensureSchema } from "../db/schema.ts";
import { isDuplicate, type Query } from "../db/query.ts";
import { assertWhole, type Charged, type Closed, type EntryKind, type Held, type Ledger, type Options } from "./ledger.ts";

/**
 * The credits ledger on Postgres, keeping the rules in ledger.ts. The accounts must exist already (an unknown account is an error, not an empty balance).
 *
 * Every change is ONE statement that does three things together: it checks for an earlier answer to the same idempotency key, moves the account's balance only if
 * the result stays at or above zero, and writes the entry. Postgres locks the account's row while it updates it, so two spends at once take turns and the second
 * sees the first one's result; they cannot both pass the check. Two requests racing with the same key both reach the unique index, one is refused (SQLSTATE 23505)
 * and its whole statement is undone, and it then answers from the entry that won.
 */

interface Moved {
  entryId: number | null;
  balance: number | null;
  priorId: number | null;
  priorHold: string | null;
}

export function createSqlLedger(query: Query): Ledger {
  async function balanceOf(accountId: string): Promise<number | null> {
    await ensureSchema(query);
    const r = await query(`SELECT balance FROM accounts WHERE id = $1`, [accountId]);
    return r.length ? Number(r[0].balance) : null;
  }

  /** Moves an account's balance by `delta` and writes the entry, as one statement. */
  async function move(accountId: string, delta: number, kind: EntryKind, o: Options, holdId: string | null): Promise<Moved> {
    await ensureSchema(query);
    const rows = await query(
      `WITH prior AS (
         SELECT id, hold_id FROM credit_entries WHERE account_id = $1::text AND idem_key = $5::text
       ),
       upd AS (
         UPDATE accounts SET balance = balance + $2::integer
         WHERE id = $1::text AND balance + $2::integer >= 0 AND NOT EXISTS (SELECT 1 FROM prior)
         RETURNING balance
       ),
       ins AS (
         INSERT INTO credit_entries (account_id, amount, kind, reason, hold_id, idem_key)
         SELECT $1::text, $2::integer, $3::text, $4::text, $6::text, $5::text FROM upd
         RETURNING id
       )
       SELECT (SELECT id FROM ins) AS entry_id, (SELECT balance FROM upd) AS balance, (SELECT id FROM prior) AS prior_id, (SELECT hold_id FROM prior) AS prior_hold`,
      [accountId, delta, kind, o.reason, o.idemKey ?? null, holdId],
    );
    const r = rows[0] ?? {};
    return { entryId: r.entry_id == null ? null : Number(r.entry_id), balance: r.balance == null ? null : Number(r.balance), priorId: r.prior_id == null ? null : Number(r.prior_id), priorHold: r.prior_hold == null ? null : String(r.prior_hold) };
  }

  /** `move`, with a lost race on the idempotency key answered as the repeat it is. */
  async function moveOnce(accountId: string, delta: number, kind: EntryKind, o: Options, holdId: string | null): Promise<Moved> {
    try {
      return await move(accountId, delta, kind, o, holdId);
    } catch (e) {
      if (!isDuplicate(e) || !o.idemKey) throw e;
      const r = await query(`SELECT id, hold_id FROM credit_entries WHERE account_id = $1 AND idem_key = $2`, [accountId, o.idemKey]);
      return { entryId: null, balance: null, priorId: Number(r[0].id), priorHold: r[0].hold_id == null ? null : String(r[0].hold_id) };
    }
  }

  async function missing(accountId: string): Promise<never> {
    throw new Error(`unknown account ${accountId}`);
  }

  /** A grant or a refund: adds credits, the same way. */
  async function add(accountId: string, amount: number, kind: "grant" | "refund", o: Options) {
    assertWhole(amount);
    const m = await moveOnce(accountId, amount, kind, o, null);
    if (m.entryId !== null) return { balance: m.balance!, entryId: m.entryId, repeat: false };
    if (m.priorId !== null) return { balance: (await balanceOf(accountId)) ?? 0, entryId: m.priorId, repeat: true };
    return missing(accountId);
  }

  async function close(holdId: string, kind: "settle" | "release", actual: number | null): Promise<Closed> {
    await ensureSchema(query);
    const h = await query(`SELECT account_id, -amount AS held FROM credit_entries WHERE hold_id = $1 AND kind = 'hold'`, [holdId]);
    if (h.length === 0) return { ok: false, reason: "unknown-hold" };
    const closed = await query(`SELECT 1 FROM credit_entries WHERE hold_id = $1 AND kind IN ('settle', 'release')`, [holdId]);
    if (closed.length > 0) return { ok: false, reason: "already-closed" };
    const accountId = String(h[0].account_id);
    const held = Number(h[0].held);
    // A job that cost more than was held is not quietly charged the difference: the caller decides.
    if (actual !== null && actual > held) return { ok: false, reason: "over-hold" };
    const refunded = actual === null ? held : held - actual;
    try {
      const rows = await query(
        `WITH ins AS (
           INSERT INTO credit_entries (account_id, amount, kind, reason, hold_id) VALUES ($1::text, $2::integer, $3::text, $4::text, $5::text) RETURNING id
         ),
         upd AS (
           UPDATE accounts SET balance = balance + $2::integer WHERE id = $1::text AND EXISTS (SELECT 1 FROM ins) RETURNING balance
         )
         SELECT balance FROM upd`,
        [accountId, refunded, kind, kind === "settle" ? "unused part of a hold" : "hold released", holdId],
      );
      return { ok: true, balance: Number(rows[0].balance), refunded };
    } catch (e) {
      // Two closes at once: the other one won.
      if (isDuplicate(e)) return { ok: false, reason: "already-closed" };
      throw e;
    }
  }

  return {
    async balance(accountId) {
      return (await balanceOf(accountId)) ?? 0;
    },
    grant: (accountId, amount, opts) => add(accountId, amount, "grant", opts),
    refund: (accountId, amount, opts) => add(accountId, amount, "refund", opts),
    async spend(accountId, amount, opts): Promise<Charged> {
      assertWhole(amount);
      const m = await moveOnce(accountId, -amount, "spend", opts, null);
      if (m.entryId !== null) return { ok: true, balance: m.balance!, entryId: m.entryId, repeat: false };
      if (m.priorId !== null) return { ok: true, balance: (await balanceOf(accountId)) ?? 0, entryId: m.priorId, repeat: true };
      const have = await balanceOf(accountId);
      if (have === null) return missing(accountId);
      return { ok: false, reason: "insufficient", balance: have };
    },
    async hold(accountId, amount, opts): Promise<Held> {
      assertWhole(amount);
      const holdId = `hold_${randomUUID()}`;
      const m = await moveOnce(accountId, -amount, "hold", opts, holdId);
      if (m.entryId !== null) return { ok: true, balance: m.balance!, holdId, repeat: false };
      if (m.priorId !== null) return { ok: true, balance: (await balanceOf(accountId)) ?? 0, holdId: m.priorHold ?? holdId, repeat: true };
      const have = await balanceOf(accountId);
      if (have === null) return missing(accountId);
      return { ok: false, reason: "insufficient", balance: have };
    },
    async settle(holdId, actual) {
      assertWhole(actual, true);
      return close(holdId, "settle", actual);
    },
    async release(holdId) {
      return close(holdId, "release", null);
    },
  };
}

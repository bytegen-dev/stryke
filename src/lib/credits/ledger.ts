/**
 * The credits ledger: what a person has to spend, as a list of entries that is only ever added to. A balance is the sum of an account's entries, so it can
 * always be explained and checked; nothing is edited or deleted after it is written.
 *
 * Credits are whole numbers. Anything costly (scoring a call, a model reply) spends them. A long job first holds what it might use, then settles the real
 * cost and gives the rest back, so a job that stops half way does not cost the whole price. An action can carry an idempotency key: asking again with the same
 * key returns the first answer and charges nothing more, so a double click or a retried request never pays twice.
 *
 * This file is the rules and an in-memory ledger that follows them (used by local runs). The Postgres version is in sqlLedger.ts and keeps the same rules, above
 * all that a spend checks the balance and writes its entry as one step, so two at once cannot both pass; its tables are in src/lib/db/schema.ts. Both run the same tests.
 */

export type EntryKind = "grant" | "spend" | "hold" | "settle" | "release" | "refund";

export interface LedgerEntry {
  id: number;
  accountId: string;
  /** Positive adds credits, negative takes them. */
  amount: number;
  kind: EntryKind;
  /** Why (a plain note, such as "monthly allowance" or "call scorecard"), and for a hold's entries the hold they belong to. */
  reason: string;
  holdId: string | null;
  idemKey: string | null;
  /** Seconds since 1970. */
  at: number;
}

export interface Options {
  reason: string;
  /** Asking again with the same key returns the first answer and changes nothing. */
  idemKey?: string;
}

export type Charged = { ok: true; balance: number; entryId: number; repeat: boolean } | { ok: false; reason: "insufficient"; balance: number };
export type Held = { ok: true; balance: number; holdId: string; repeat: boolean } | { ok: false; reason: "insufficient"; balance: number };
export type Closed = { ok: true; balance: number; refunded: number } | { ok: false; reason: "unknown-hold" | "already-closed" | "over-hold" };

export interface Ledger {
  balance(accountId: string): Promise<number>;
  /** Adds credits (a monthly allowance, a purchase). */
  grant(accountId: string, amount: number, opts: Options): Promise<{ balance: number; entryId: number; repeat: boolean }>;
  /** Takes credits, if the balance covers it. The check and the entry are one step. */
  spend(accountId: string, amount: number, opts: Options): Promise<Charged>;
  /** Sets credits aside for a job that may use up to this much. */
  hold(accountId: string, amount: number, opts: Options): Promise<Held>;
  /** Closes a hold at what the job really cost (up to the amount held) and gives the rest back. */
  settle(holdId: string, actual: number): Promise<Closed>;
  /** Closes a hold, giving everything back (the job did not run). */
  release(holdId: string): Promise<Closed>;
  /** Gives credits back for something already charged (a failed job). */
  refund(accountId: string, amount: number, opts: Options): Promise<{ balance: number; entryId: number; repeat: boolean }>;
}

/** Credits are whole numbers, above zero (or from zero, for the real cost of a job). */
export function assertWhole(amount: number, allowZero = false): void {
  if (!Number.isInteger(amount) || amount < (allowZero ? 0 : 1)) throw new RangeError("Credits are whole numbers, and an amount has to be above zero.");
}

/** A ledger kept in memory, following the rules above. */
export function createMemoryLedger(now: () => number = () => Math.floor(Date.now() / 1000)): Ledger & { entries: readonly LedgerEntry[] } {
  const entries: LedgerEntry[] = [];
  const holds = new Map<string, { accountId: string; amount: number; closed: boolean }>();
  const byKey = new Map<string, unknown>();
  let nextId = 1;

  const balance = (accountId: string) => entries.filter((e) => e.accountId === accountId).reduce((sum, e) => sum + e.amount, 0);
  function add(accountId: string, amount: number, kind: EntryKind, o: { reason: string; idemKey?: string }, holdId: string | null = null): LedgerEntry {
    const e: LedgerEntry = { id: nextId++, accountId, amount, kind, reason: o.reason, holdId, idemKey: o.idemKey ?? null, at: now() };
    entries.push(e);
    return e;
  }
  /** The first answer to a key, marked as a repeat; or null when the key is new. A key belongs to one action on one account. */
  function seen<T extends object>(accountId: string, opts: Options): (T & { repeat: true }) | null {
    if (!opts.idemKey) return null;
    const prior = byKey.get(`${accountId}:${opts.idemKey}`);
    return prior ? ({ ...(prior as T), repeat: true } as T & { repeat: true }) : null;
  }
  const remember = (accountId: string, opts: Options, result: object) => {
    if (opts.idemKey) byKey.set(`${accountId}:${opts.idemKey}`, result);
  };

  return {
    entries,
    async balance(accountId) {
      return balance(accountId);
    },
    async grant(accountId, amount, opts) {
      assertWhole(amount);
      const prior = seen<{ balance: number; entryId: number }>(accountId, opts);
      if (prior) return prior;
      const e = add(accountId, amount, "grant", opts);
      const result = { balance: balance(accountId), entryId: e.id, repeat: false };
      remember(accountId, opts, result);
      return result;
    },
    async spend(accountId, amount, opts) {
      assertWhole(amount);
      const prior = seen<Extract<Charged, { ok: true }>>(accountId, opts);
      if (prior) return prior;
      const have = balance(accountId);
      if (have < amount) return { ok: false, reason: "insufficient", balance: have };
      const e = add(accountId, -amount, "spend", opts);
      const result = { ok: true as const, balance: balance(accountId), entryId: e.id, repeat: false };
      remember(accountId, opts, result);
      return result;
    },
    async hold(accountId, amount, opts) {
      assertWhole(amount);
      const prior = seen<Extract<Held, { ok: true }>>(accountId, opts);
      if (prior) return prior;
      const have = balance(accountId);
      if (have < amount) return { ok: false, reason: "insufficient", balance: have };
      const holdId = `hold_${nextId}`;
      add(accountId, -amount, "hold", opts, holdId);
      holds.set(holdId, { accountId, amount, closed: false });
      const result = { ok: true as const, balance: balance(accountId), holdId, repeat: false };
      remember(accountId, opts, result);
      return result;
    },
    async settle(holdId, actual) {
      assertWhole(actual, true);
      const h = holds.get(holdId);
      if (!h) return { ok: false, reason: "unknown-hold" };
      if (h.closed) return { ok: false, reason: "already-closed" };
      // A job that cost more than was held is not quietly charged the difference: the caller decides (spend it separately, or hold more next time).
      if (actual > h.amount) return { ok: false, reason: "over-hold" };
      h.closed = true;
      const refunded = h.amount - actual;
      // The closing entry is written even when the job used all of it (an amount of zero), so every closed hold has one.
      add(h.accountId, refunded, "settle", { reason: "unused part of a hold" }, holdId);
      return { ok: true, balance: balance(h.accountId), refunded };
    },
    async release(holdId) {
      const h = holds.get(holdId);
      if (!h) return { ok: false, reason: "unknown-hold" };
      if (h.closed) return { ok: false, reason: "already-closed" };
      h.closed = true;
      add(h.accountId, h.amount, "release", { reason: "hold released" }, holdId);
      return { ok: true, balance: balance(h.accountId), refunded: h.amount };
    },
    async refund(accountId, amount, opts) {
      assertWhole(amount);
      const prior = seen<{ balance: number; entryId: number }>(accountId, opts);
      if (prior) return prior;
      const e = add(accountId, amount, "refund", opts);
      const result = { balance: balance(accountId), entryId: e.id, repeat: false };
      remember(accountId, opts, result);
      return result;
    },
  };
}

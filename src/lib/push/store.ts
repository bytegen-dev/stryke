import type { Query } from "../db/query.ts";
import { ensureSchema } from "../db/schema.ts";

/** A browser's push address: where the push service delivers to it, and the keys that make the message readable only by it. */
export interface PushSub {
  endpoint: string;
  p256dh: string;
  auth: string;
}

export interface PushStore {
  /** Saves a subscription for an account. The same endpoint saved again replaces the earlier one (a browser has one owner at a time). */
  add(accountId: string, sub: PushSub): Promise<void>;
  list(accountId: string): Promise<PushSub[]>;
  /** Forgets an endpoint, wherever it is kept: a push service said the browser is gone. */
  removeEndpoint(endpoint: string): Promise<void>;
  /** Forgets one of the account's own subscriptions (the person turned notifications off). True when it was there. */
  removeFor(accountId: string, endpoint: string): Promise<boolean>;
}

export function createMemoryPushStore(): PushStore {
  const subs = new Map<string, PushSub & { accountId: string }>();
  return {
    async add(accountId, sub) {
      subs.set(sub.endpoint, { ...sub, accountId });
    },
    async list(accountId) {
      return [...subs.values()].filter((s) => s.accountId === accountId).map(({ endpoint, p256dh, auth }) => ({ endpoint, p256dh, auth }));
    },
    async removeEndpoint(endpoint) {
      subs.delete(endpoint);
    },
    async removeFor(accountId, endpoint) {
      const s = subs.get(endpoint);
      if (!s || s.accountId !== accountId) return false;
      subs.delete(endpoint);
      return true;
    },
  };
}

export function createSqlPushStore(query: Query): PushStore {
  return {
    async add(accountId, sub) {
      await ensureSchema(query);
      await query(
        `INSERT INTO push_subscriptions (account_id, endpoint, p256dh, auth) VALUES ($1, $2, $3, $4)
         ON CONFLICT (endpoint) DO UPDATE SET account_id = EXCLUDED.account_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth`,
        [accountId, sub.endpoint, sub.p256dh, sub.auth],
      );
    },
    async list(accountId) {
      await ensureSchema(query);
      return (await query(`SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE account_id = $1 ORDER BY id`, [accountId])).map((r) => ({ endpoint: String(r.endpoint), p256dh: String(r.p256dh), auth: String(r.auth) }));
    },
    async removeEndpoint(endpoint) {
      await ensureSchema(query);
      await query(`DELETE FROM push_subscriptions WHERE endpoint = $1`, [endpoint]);
    },
    async removeFor(accountId, endpoint) {
      await ensureSchema(query);
      return (await query(`DELETE FROM push_subscriptions WHERE account_id = $1 AND endpoint = $2 RETURNING id`, [accountId, endpoint])).length > 0;
    },
  };
}

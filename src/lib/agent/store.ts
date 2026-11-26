import type { Query } from "../db/query.ts";
import { ensureSchema } from "../db/schema.ts";
import { cleanProfile, defaultProfile, type AgentProfile } from "./profile.ts";

/**
 * The CoTrader's profile for each account, and how many messages the account has sent today. There is a version in memory (local runs without a database) and one on
 * Postgres, which keep the same rules and run the same tests.
 */

/** Messages one account may send in a day (UTC). The model costs real money per message, so it is capped. */
export const DAILY_MESSAGES = 40;

export interface AgentStore {
  /** The account's profile, or the default one when it has never saved one. */
  get(accountId: string): Promise<AgentProfile>;
  save(accountId: string, profile: AgentProfile): Promise<AgentProfile>;
  /** Whether the person has created their CoTrader (saved a profile at least once). */
  has(accountId: string): Promise<boolean>;
  /** Counts one message for the day and says whether it is allowed. Past the limit it counts nothing and says no. */
  take(accountId: string, day: string, limit: number): Promise<{ ok: boolean; left: number }>;
  /** How many messages are left today. */
  left(accountId: string, day: string, limit: number): Promise<number>;
}

/** The day as a key, in UTC: "2026-11-26". */
export const dayOf = (seconds: number): string => new Date(seconds * 1000).toISOString().slice(0, 10);

export function createMemoryAgentStore(): AgentStore {
  const profiles = new Map<string, AgentProfile>();
  const used = new Map<string, number>();
  const key = (a: string, d: string) => `${a}|${d}`;
  return {
    async get(accountId) {
      return { ...(profiles.get(accountId) ?? defaultProfile(accountId)) };
    },
    async save(accountId, profile) {
      const p = cleanProfile(profile);
      profiles.set(accountId, p);
      return { ...p };
    },
    async has(accountId) {
      return profiles.has(accountId);
    },
    async take(accountId, day, limit) {
      const n = used.get(key(accountId, day)) ?? 0;
      if (n >= limit) return { ok: false, left: 0 };
      used.set(key(accountId, day), n + 1);
      return { ok: true, left: limit - n - 1 };
    },
    async left(accountId, day, limit) {
      return Math.max(0, limit - (used.get(key(accountId, day)) ?? 0));
    },
  };
}

export function createSqlAgentStore(query: Query): AgentStore {
  const run = async <T extends Record<string, unknown>>(sql: string, params: unknown[]): Promise<T[]> => {
    await ensureSchema(query);
    return (await query(sql, params)) as T[];
  };
  return {
    async get(accountId) {
      const rows = await run<{ name: string; tone: string; personality: string; logo: string }>("SELECT name, tone, personality, logo FROM agent_profiles WHERE account_id = $1", [accountId]);
      return rows[0] ? cleanProfile(rows[0]) : defaultProfile(accountId);
    },
    async save(accountId, profile) {
      const p = cleanProfile(profile);
      await run(
        `INSERT INTO agent_profiles (account_id, name, tone, personality, logo) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (account_id) DO UPDATE SET name = EXCLUDED.name, tone = EXCLUDED.tone, personality = EXCLUDED.personality, logo = EXCLUDED.logo, updated_at = now()`,
        [accountId, p.name, p.tone, p.personality, p.logo],
      );
      return p;
    },
    async has(accountId) {
      return (await run("SELECT 1 FROM agent_profiles WHERE account_id = $1", [accountId])).length > 0;
    },
    async take(accountId, day, limit) {
      // One statement counts the message only while the day is under the limit, so two at once cannot both pass the last place.
      const rows = await run<{ messages: number }>(
        `INSERT INTO agent_usage (account_id, day, messages) VALUES ($1, $2, 1)
         ON CONFLICT (account_id, day) DO UPDATE SET messages = agent_usage.messages + 1 WHERE agent_usage.messages < $3
         RETURNING messages`,
        [accountId, day, limit],
      );
      return rows[0] ? { ok: true, left: Math.max(0, limit - Number(rows[0].messages)) } : { ok: false, left: 0 };
    },
    async left(accountId, day, limit) {
      const rows = await run<{ messages: number }>("SELECT messages FROM agent_usage WHERE account_id = $1 AND day = $2", [accountId, day]);
      return Math.max(0, limit - Number(rows[0]?.messages ?? 0));
    },
  };
}

import { randomUUID } from "node:crypto";
import type { Query } from "../db/query.ts";
import { ensureSchema } from "../db/schema.ts";
import { cleanProfile, newSeed, type Agent, type AgentProfile } from "./profile.ts";
import { proposalKey, readProposals, readResults, type Proposal, type ProposalResult } from "./paperTrade.ts";

/**
 * The CoTraders each account has made, and how many messages the account has sent today. There is a version in memory (local runs without a database) and one on
 * Postgres, which keep the same rules and run the same tests.
 */

/** Messages one account may send in a day (UTC), across all its CoTraders. The model costs real money per message, so it is capped. */
export const DAILY_MESSAGES = 10;

/** CoTraders one account may have. */
export const MAX_AGENTS = 5;

/** A person's own model account. The key is kept sealed (see secret.ts); only the chat route opens it. */
export interface StoredProvider {
  kind: "openrouter" | "custom";
  keyEnc: string;
  baseUrl: string;
  model: string;
}

/** One message of a saved conversation. `at` is when it was said (ms since 1970). */
export interface SavedTurn {
  role: "user" | "assistant";
  content: string;
  /** What the CoTrader looked at to answer. */
  looked?: string[];
  /** The paper trades it suggested in this answer, for the cards that open them for review. */
  proposals?: Proposal[];
  /** How each of those ended, in the same order: placed, closed without placing, or null while it waits. */
  results?: (ProposalResult | null)[];
  /** The earlier message this one replies to (a short quote of it). */
  replyTo?: { from: "user" | "assistant"; text: string };
  at: number;
}

/** The most messages kept for one CoTrader: the newest. */
export const MAX_SAVED = 200;

export interface AgentStore {
  /** The account's CoTraders, oldest first. */
  list(accountId: string): Promise<Agent[]>;
  /** One of the account's CoTraders, or null when there is none with that id (another account's counts as none). */
  get(accountId: string, id: string): Promise<Agent | null>;
  /** Makes a CoTrader from a cleaned profile, with a generated picture when none was chosen, and makes it the default. Null when the account already has the most it may. */
  create(accountId: string, profile: AgentProfile): Promise<Agent | null>;
  /** Replaces a CoTrader's profile. Null when there is none with that id. */
  update(accountId: string, id: string, profile: AgentProfile): Promise<Agent | null>;
  /** Makes one CoTrader the default, and no other. False when there is none with that id. */
  setDefault(accountId: string, id: string): Promise<boolean>;
  /** Deletes a CoTrader (when it was the default, the oldest left becomes it). False when there is none with that id. */
  remove(accountId: string, id: string): Promise<boolean>;
  /** The saved conversation with one CoTrader, oldest first (the newest `MAX_SAVED`). Empty when there is none or no such CoTrader. */
  messages(accountId: string, agentId: string): Promise<SavedTurn[]>;
  /** Adds to the saved conversation, keeping only the newest `MAX_SAVED`. Does nothing when the account has no such CoTrader. */
  addMessages(accountId: string, agentId: string, turns: SavedTurn[]): Promise<void>;
  /** Records how a suggested trade ended, on the newest saved answer that holds it and has no result for it yet. False when there is no such answer. */
  settleProposal(accountId: string, agentId: string, proposal: unknown, result: ProposalResult): Promise<boolean>;
  /** Forgets the saved conversation with one CoTrader. */
  clearMessages(accountId: string, agentId: string): Promise<void>;
  /** The account's own model account, or null when it uses the shared one. */
  getProvider(accountId: string): Promise<StoredProvider | null>;
  setProvider(accountId: string, provider: StoredProvider): Promise<void>;
  /** Forgets the account's own model account. False when it had none. */
  removeProvider(accountId: string): Promise<boolean>;
  /** Counts one message for the day and says whether it is allowed. Past the limit it counts nothing and says no. */
  take(accountId: string, day: string, limit: number): Promise<{ ok: boolean; left: number }>;
  /** Gives back one message counted for the day (a message that could not be answered is not charged). Never below none. */
  refund(accountId: string, day: string): Promise<void>;
  /** How many messages are left today. */
  left(accountId: string, day: string, limit: number): Promise<number>;
}

/** The results of one answer after one of its suggestions (the first that matches and has no result yet) is given its result; null when none matches. */
function settleIn(proposals: Proposal[], results: unknown, key: string, result: ProposalResult): (ProposalResult | null)[] | null {
  const have = readResults(results, proposals.length);
  const at = proposals.findIndex((p, i) => have[i] === null && proposalKey(p) === key);
  if (at < 0) return null;
  have[at] = result;
  return have;
}

/** The day as a key, in UTC: "2026-11-26". */
export const dayOf = (seconds: number): string => new Date(seconds * 1000).toISOString().slice(0, 10);

const made = (profile: AgentProfile): AgentProfile => {
  const p = cleanProfile(profile);
  return p.logo ? p : { ...p, logo: newSeed() };
};

export function createMemoryAgentStore(): AgentStore {
  const agents = new Map<string, (Agent & { accountId: string })[]>();
  const used = new Map<string, number>();
  const providers = new Map<string, StoredProvider>();
  const key = (a: string, d: string) => `${a}|${d}`;
  const saved = new Map<string, SavedTurn[]>();
  const strip = (a: Agent): Agent => ({ id: a.id, name: a.name, tone: a.tone, personality: a.personality, logo: a.logo, asleep: a.asleep, model: a.model, isDefault: a.isDefault });
  return {
    async list(accountId) {
      return (agents.get(accountId) ?? []).map(strip);
    },
    async get(accountId, id) {
      const a = (agents.get(accountId) ?? []).find((x) => x.id === id);
      return a ? strip(a) : null;
    },
    async create(accountId, profile) {
      const mine = agents.get(accountId) ?? [];
      if (mine.length >= MAX_AGENTS) return null;
      // The newest CoTrader is the default: the person has just made it, so it is the one they want.
      for (const x of mine) x.isDefault = false;
      const a = { id: `agt_${randomUUID().replace(/-/g, "")}`, accountId, isDefault: true, ...made(profile) };
      agents.set(accountId, [...mine, a]);
      return strip(a);
    },
    async update(accountId, id, profile) {
      const mine = agents.get(accountId) ?? [];
      const at = mine.findIndex((x) => x.id === id);
      if (at < 0) return null;
      const p = cleanProfile(profile);
      mine[at] = { ...mine[at], ...p, logo: p.logo || mine[at].logo };
      return strip(mine[at]);
    },
    async setDefault(accountId, id) {
      const mine = agents.get(accountId) ?? [];
      if (!mine.some((x) => x.id === id)) return false;
      for (const x of mine) x.isDefault = x.id === id;
      return true;
    },
    async remove(accountId, id) {
      const mine = agents.get(accountId) ?? [];
      const rest = mine.filter((x) => x.id !== id);
      agents.set(accountId, rest);
      saved.delete(key(accountId, id));
      if (rest.length > 0 && !rest.some((x) => x.isDefault)) rest[0].isDefault = true;
      return rest.length !== mine.length;
    },
    async messages(accountId, agentId) {
      return (saved.get(key(accountId, agentId)) ?? []).map((t) => ({ ...t }));
    },
    async addMessages(accountId, agentId, turns) {
      if (!(agents.get(accountId) ?? []).some((x) => x.id === agentId)) return;
      const clean = (t: SavedTurn): SavedTurn => {
        const { proposals, ...rest } = t;
        const kept = readProposals(proposals ?? []);
        return kept.length ? { ...rest, proposals: kept } : { ...rest };
      };
      saved.set(key(accountId, agentId), [...(saved.get(key(accountId, agentId)) ?? []), ...turns.map(clean)].slice(-MAX_SAVED));
    },
    async settleProposal(accountId, agentId, proposal, result) {
      const k = proposalKey(proposal);
      const list = saved.get(key(accountId, agentId)) ?? [];
      for (let i = list.length - 1; i >= 0; i--) {
        const found = settleIn(list[i].proposals ?? [], list[i].results, k, result);
        if (found) {
          list[i] = { ...list[i], results: found };
          return true;
        }
      }
      return false;
    },
    async clearMessages(accountId, agentId) {
      saved.delete(key(accountId, agentId));
    },
    async getProvider(accountId) {
      const p = providers.get(accountId);
      return p ? { ...p } : null;
    },
    async setProvider(accountId, provider) {
      providers.set(accountId, { ...provider });
    },
    async removeProvider(accountId) {
      return providers.delete(accountId);
    },
    async take(accountId, day, limit) {
      const n = used.get(key(accountId, day)) ?? 0;
      if (n >= limit) return { ok: false, left: 0 };
      used.set(key(accountId, day), n + 1);
      return { ok: true, left: limit - n - 1 };
    },
    async refund(accountId, day) {
      const n = used.get(key(accountId, day)) ?? 0;
      if (n > 0) used.set(key(accountId, day), n - 1);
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
  type Row = { id: string; name: string; tone: string; personality: string; logo: string; asleep: boolean; model: string; is_default: boolean };
  const COLUMNS = "id, name, tone, personality, logo, asleep, model, is_default";
  const agent = (r: Row): Agent => ({ id: r.id, ...cleanProfile({ ...r, asleep: r.asleep === true }), isDefault: r.is_default === true });
  return {
    async list(accountId) {
      return (await run<Row>(`SELECT ${COLUMNS} FROM agents WHERE account_id = $1 ORDER BY created_at, id`, [accountId])).map(agent);
    },
    async get(accountId, id) {
      const rows = await run<Row>(`SELECT ${COLUMNS} FROM agents WHERE account_id = $1 AND id = $2`, [accountId, id]);
      return rows[0] ? agent(rows[0]) : null;
    },
    async create(accountId, profile) {
      const p = made(profile);
      const rows = await run<Row>(
        `INSERT INTO agents (id, account_id, name, tone, personality, logo, asleep, model, is_default)
         SELECT $1, $2, $3, $4, $5, $6, $8, $9, false WHERE (SELECT count(*) FROM agents WHERE account_id = $2) < $7
         RETURNING ${COLUMNS}`,
        [`agt_${randomUUID().replace(/-/g, "")}`, accountId, p.name, p.tone, p.personality, p.logo, MAX_AGENTS, p.asleep, p.model],
      );
      if (!rows[0]) return null;
      // The newest CoTrader is the default: the person has just made it, so it is the one they want.
      await run("UPDATE agents SET is_default = (id = $2) WHERE account_id = $1", [accountId, rows[0].id]);
      return agent({ ...rows[0], is_default: true });
    },
    async update(accountId, id, profile) {
      const p = cleanProfile(profile);
      const rows = await run<Row>(
        `UPDATE agents SET name = $3, tone = $4, personality = $5, logo = CASE WHEN $6 = '' THEN logo ELSE $6 END, asleep = $7, model = $8, updated_at = now()
         WHERE account_id = $1 AND id = $2 RETURNING ${COLUMNS}`,
        [accountId, id, p.name, p.tone, p.personality, p.logo, p.asleep, p.model],
      );
      return rows[0] ? agent(rows[0]) : null;
    },
    async setDefault(accountId, id) {
      const rows = await run("UPDATE agents SET is_default = (id = $2) WHERE account_id = $1 AND EXISTS (SELECT 1 FROM agents WHERE account_id = $1 AND id = $2) RETURNING id", [accountId, id]);
      return rows.length > 0;
    },
    async remove(accountId, id) {
      const gone = (await run("DELETE FROM agents WHERE account_id = $1 AND id = $2 RETURNING id", [accountId, id])).length > 0;
      // If the default went, the oldest left takes its place.
      if (gone) await run("UPDATE agents SET is_default = true WHERE account_id = $1 AND NOT EXISTS (SELECT 1 FROM agents WHERE account_id = $1 AND is_default) AND id = (SELECT id FROM agents WHERE account_id = $1 ORDER BY created_at, id LIMIT 1)", [accountId]);
      return gone;
    },
    async messages(accountId, agentId) {
      const rows = await run<{ role: string; content: string; looked: string; proposals: string; results: string; reply_to: string | null; at: number | string }>(
        `SELECT role, content, looked, proposals, results, reply_to, (extract(epoch FROM created_at) * 1000)::bigint AS at
         FROM (SELECT * FROM agent_messages WHERE account_id = $1 AND agent_id = $2 ORDER BY id DESC LIMIT ${MAX_SAVED}) m ORDER BY id`,
        [accountId, agentId],
      );
      return rows.map((r) => {
        const turn: SavedTurn = { role: r.role === "user" ? "user" : "assistant", content: r.content, at: Number(r.at) };
        try {
          const looked = JSON.parse(r.looked) as unknown;
          if (Array.isArray(looked) && looked.length) turn.looked = looked.filter((x): x is string => typeof x === "string");
          const proposals = readProposals(JSON.parse(r.proposals) as unknown);
          if (proposals.length) {
            turn.proposals = proposals;
            const results = readResults(JSON.parse(r.results) as unknown, proposals.length);
            if (results.some(Boolean)) turn.results = results;
          }
          const q = r.reply_to ? (JSON.parse(r.reply_to) as { from?: unknown; text?: unknown }) : null;
          if (q && (q.from === "user" || q.from === "assistant") && typeof q.text === "string") turn.replyTo = { from: q.from, text: q.text };
        } catch {
          /* a damaged extra is left out; the words are kept */
        }
        return turn;
      });
    },
    async addMessages(accountId, agentId, turns) {
      if (turns.length === 0) return;
      for (const t of turns) {
        await run(
          `INSERT INTO agent_messages (account_id, agent_id, role, content, looked, proposals, reply_to, created_at)
           SELECT $1, $2, $3, $4, $5, $6, $7, to_timestamp($8::double precision / 1000) WHERE EXISTS (SELECT 1 FROM agents WHERE account_id = $1 AND id = $2)`,
          [accountId, agentId, t.role, t.content, JSON.stringify(t.looked ?? []), JSON.stringify(readProposals(t.proposals ?? [])), t.replyTo ? JSON.stringify(t.replyTo) : null, t.at],
        );
      }
      await run(`DELETE FROM agent_messages WHERE account_id = $1 AND agent_id = $2 AND id NOT IN (SELECT id FROM agent_messages WHERE account_id = $1 AND agent_id = $2 ORDER BY id DESC LIMIT ${MAX_SAVED})`, [accountId, agentId]);
    },
    async settleProposal(accountId, agentId, proposal, result) {
      const k = proposalKey(proposal);
      const rows = await run<{ id: number | string; proposals: string; results: string }>(
        "SELECT id, proposals, results FROM agent_messages WHERE account_id = $1 AND agent_id = $2 AND proposals <> '[]' ORDER BY id DESC LIMIT 50",
        [accountId, agentId],
      );
      for (const r of rows) {
        let found: (ProposalResult | null)[] | null = null;
        try {
          found = settleIn(readProposals(JSON.parse(r.proposals) as unknown), JSON.parse(r.results) as unknown, k, result);
        } catch {
          /* a damaged row is passed over */
        }
        if (found) {
          await run("UPDATE agent_messages SET results = $2 WHERE id = $1", [r.id, JSON.stringify(found)]);
          return true;
        }
      }
      return false;
    },
    async clearMessages(accountId, agentId) {
      await run("DELETE FROM agent_messages WHERE account_id = $1 AND agent_id = $2", [accountId, agentId]);
    },
    async getProvider(accountId) {
      const rows = await run<{ kind: string; key_enc: string; base_url: string; model: string }>("SELECT kind, key_enc, base_url, model FROM agent_providers WHERE account_id = $1", [accountId]);
      const r = rows[0];
      return r ? { kind: r.kind === "openrouter" ? "openrouter" : "custom", keyEnc: r.key_enc, baseUrl: r.base_url, model: r.model } : null;
    },
    async setProvider(accountId, p) {
      await run(
        `INSERT INTO agent_providers (account_id, kind, key_enc, base_url, model) VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (account_id) DO UPDATE SET kind = EXCLUDED.kind, key_enc = EXCLUDED.key_enc, base_url = EXCLUDED.base_url, model = EXCLUDED.model, updated_at = now()`,
        [accountId, p.kind, p.keyEnc, p.baseUrl, p.model],
      );
    },
    async removeProvider(accountId) {
      return (await run("DELETE FROM agent_providers WHERE account_id = $1 RETURNING account_id", [accountId])).length > 0;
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
    async refund(accountId, day) {
      await run("UPDATE agent_usage SET messages = messages - 1 WHERE account_id = $1 AND day = $2 AND messages > 0", [accountId, day]);
    },
    async left(accountId, day, limit) {
      const rows = await run<{ messages: number }>("SELECT messages FROM agent_usage WHERE account_id = $1 AND day = $2", [accountId, day]);
      return Math.max(0, limit - Number(rows[0]?.messages ?? 0));
    },
  };
}

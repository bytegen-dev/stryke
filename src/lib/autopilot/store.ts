import type { Query } from "../db/query.ts";
import { ensureSchema } from "../db/schema.ts";
import { parseAccount } from "../perps/paper.ts";
import type { AutopilotState, Status } from "./types.ts";

export interface AutopilotStore {
  /** The account's run (its latest, running or finished), or null when it has never started one. */
  get(accountId: string): Promise<AutopilotState | null>;
  /** Keeps the account's run, replacing the one it had: an account has one at a time. */
  save(accountId: string, state: AutopilotState): Promise<void>;
  /** Every run that is still going (running or paused), across accounts, for the scheduler. */
  live(limit: number): Promise<{ accountId: string; state: AutopilotState }[]>;
  /** Claims the account's run until `now + ms`. False while another caller holds it. */
  lock(accountId: string, now: number, ms: number): Promise<boolean>;
  unlock(accountId: string): Promise<void>;
}

const STATUSES: Status[] = ["running", "paused", "target_hit", "ended", "stopped", "drawdown"];

/** A stored run read back, or null when it is not one. Anything missing is a run that cannot be trusted, so it is left alone rather than patched. */
export function parseState(json: unknown): AutopilotState | null {
  const s = json as Partial<AutopilotState> | null;
  if (!s || typeof s !== "object" || !s.config || !STATUSES.includes(s.status as Status)) return null;
  const account = parseAccount(s.account);
  const c = s.config;
  const finite = (n: unknown) => typeof n === "number" && Number.isFinite(n);
  if (!account || !Array.isArray(s.carry) || !Array.isArray(s.events) || !finite(c.budget) || !finite(c.targetPct) || !finite(c.deadline) || !finite(c.maxLeverage) || !finite(s.vault) || !finite(s.peakEquity)) return null;
  return { ...(s as AutopilotState), account, lastDecisionAt: finite(s.lastDecisionAt) ? s.lastDecisionAt! : 0, lastRunAt: finite(s.lastRunAt) ? s.lastRunAt! : 0, seq: finite(s.seq) ? s.seq! : 0 };
}

const clone = (s: AutopilotState): AutopilotState => JSON.parse(JSON.stringify(s)) as AutopilotState;

export function createMemoryAutopilotStore(): AutopilotStore {
  const rows = new Map<string, AutopilotState>();
  const locks = new Map<string, number>();
  return {
    async lock(accountId, now, ms) {
      if ((locks.get(accountId) ?? 0) > now) return false;
      locks.set(accountId, now + ms);
      return true;
    },
    async unlock(accountId) {
      locks.delete(accountId);
    },
    async get(accountId) {
      const s = rows.get(accountId);
      return s ? clone(s) : null;
    },
    async save(accountId, state) {
      rows.set(accountId, clone(state));
    },
    async live(limit) {
      return [...rows.entries()].filter(([, s]) => s.status === "running" || s.status === "paused").slice(0, limit).map(([accountId, s]) => ({ accountId, state: clone(s) }));
    },
  };
}

export function createSqlAutopilotStore(query: Query): AutopilotStore {
  const read = (text: unknown): AutopilotState | null => {
    try {
      return parseState(JSON.parse(String(text)));
    } catch {
      return null;
    }
  };
  return {
    async lock(accountId, now, ms) {
      await ensureSchema(query);
      const rows = await query("INSERT INTO autopilot_locks (account_id, until) VALUES ($1, $2) ON CONFLICT (account_id) DO UPDATE SET until = EXCLUDED.until WHERE autopilot_locks.until <= $3 RETURNING account_id", [accountId, now + ms, now]);
      return rows.length > 0;
    },
    async unlock(accountId) {
      await query("DELETE FROM autopilot_locks WHERE account_id = $1", [accountId]);
    },
    async get(accountId) {
      await ensureSchema(query);
      const rows = await query("SELECT state FROM autopilots WHERE account_id = $1", [accountId]);
      return rows[0] ? read(rows[0].state) : null;
    },
    async save(accountId, state) {
      await ensureSchema(query);
      await query(
        `INSERT INTO autopilots (account_id, status, state, updated_at) VALUES ($1, $2, $3, now()) ON CONFLICT (account_id) DO UPDATE SET status = EXCLUDED.status, state = EXCLUDED.state, updated_at = now()`,
        [accountId, state.status, JSON.stringify(state)],
      );
    },
    async live(limit) {
      await ensureSchema(query);
      const rows = await query(`SELECT account_id, state FROM autopilots WHERE status IN ('running', 'paused') ORDER BY updated_at ASC LIMIT ${Math.max(1, Math.trunc(limit))}`);
      return rows.flatMap((r) => {
        const state = read(r.state);
        return state ? [{ accountId: String(r.account_id), state }] : [];
      });
    },
  };
}

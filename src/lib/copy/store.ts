import { randomUUID } from "node:crypto";
import type { Query } from "../db/query.ts";
import { ensureSchema } from "../db/schema.ts";
import type { CopyOrder, CopySettings } from "../perps/copy.ts";

/** What a follow does: trade for the person (`live` on their wallet, `demo` on a demo account kept here) or only tell them what the trader did (`watch`). */
export type SubMode = "live" | "demo" | "watch";

/** One copy: an account following one Hyperliquid trader, on its live account or on a practice account kept here. */
export interface CopySub {
  id: string;
  accountId: string;
  mode: SubMode;
  /** The EVM wallet the copy trades for (live), lowercase; empty for a practice copy. */
  wallet: string;
  /** The trader followed (lowercase address) and the name they gave themselves, or empty. */
  lead: string;
  leadName: string;
  settings: CopySettings;
  /** Ask the person before each copy, instead of copying at once. */
  confirm: boolean;
  /** Send a notification for each trade of the trader that was seen or copied. */
  notify: boolean;
  status: "active" | "stopped";
  /** The time (ms) of the newest fill of the lead that was handled: later ones are new. */
  cursorMs: number;
  createdAt: number;
}

export type EventStatus = "pending" | "watched" | "done" | "failed" | "skipped" | "declined" | "expired";

/** What came of one fill of the lead: the orders it asked for and how they went. */
export interface CopyEvent {
  id: string;
  subId: string;
  accountId: string;
  /** The lead fill's id: one event for each fill of each copy. */
  key: string;
  market: string;
  side: string;
  /** What the lead did, as Hyperliquid words it ("Open Long"), and at what price. */
  dir: string;
  px: number;
  orders: CopyOrder[];
  status: EventStatus;
  note: string;
  createdAt: number;
  resolvedAt: number | null;
}

export interface CopyStore {
  addSub(sub: Omit<CopySub, "id" | "createdAt" | "status">): Promise<CopySub>;
  listSubs(accountId: string): Promise<CopySub[]>;
  getSub(accountId: string, id: string): Promise<CopySub | null>;
  /** Every copy that is following someone, for the worker. */
  activeSubs(): Promise<CopySub[]>;
  stopSub(accountId: string, id: string): Promise<boolean>;
  setConfirm(accountId: string, id: string, confirm: boolean): Promise<boolean>;
  setNotify(accountId: string, id: string, notify: boolean): Promise<boolean>;
  setCursor(id: string, cursorMs: number): Promise<void>;
  /** Records an event; false when this fill was already recorded for this copy. */
  addEvent(event: Omit<CopyEvent, "id" | "createdAt" | "resolvedAt">): Promise<CopyEvent | null>;
  listEvents(accountId: string, limit: number): Promise<CopyEvent[]>;
  getEvent(accountId: string, id: string): Promise<CopyEvent | null>;
  /** The newest event still waiting for an answer on this copy and market, or null. */
  pendingFor(subId: string, market: string): Promise<CopyEvent | null>;
  /** Replaces what a waiting event asks for with a newer trade of the same kind, and starts its time again. True when it was still waiting. */
  mergeEvent(id: string, orders: CopyOrder[], px: number): Promise<boolean>;
  /** Settles a pending event: only one that is still pending changes. True when it did. */
  resolveEvent(id: string, status: EventStatus, note: string): Promise<boolean>;
  /** Pending events older than this (ms) are marked expired. Returns them. */
  expirePending(olderThanMs: number): Promise<CopyEvent[]>;
  getDemo(accountId: string): Promise<string | null>;
  putDemo(accountId: string, state: string): Promise<void>;
  demoAccounts(): Promise<{ accountId: string; state: string }[]>;
}

export function createMemoryCopyStore(): CopyStore {
  const subs = new Map<string, CopySub>();
  const events = new Map<string, CopyEvent>();
  const demo = new Map<string, string>();
  return {
    async addSub(s) {
      const sub: CopySub = { ...s, id: randomUUID(), status: "active", createdAt: Date.now() };
      subs.set(sub.id, sub);
      return { ...sub };
    },
    async listSubs(accountId) {
      return [...subs.values()].filter((s) => s.accountId === accountId).sort((a, b) => b.createdAt - a.createdAt).map((s) => ({ ...s }));
    },
    async getSub(accountId, id) {
      const s = subs.get(id);
      return s && s.accountId === accountId ? { ...s } : null;
    },
    async activeSubs() {
      return [...subs.values()].filter((s) => s.status === "active").map((s) => ({ ...s }));
    },
    async stopSub(accountId, id) {
      const s = subs.get(id);
      if (!s || s.accountId !== accountId || s.status !== "active") return false;
      s.status = "stopped";
      return true;
    },
    async setConfirm(accountId, id, confirm) {
      const s = subs.get(id);
      if (!s || s.accountId !== accountId) return false;
      s.confirm = confirm;
      return true;
    },
    async setNotify(accountId, id, notify) {
      const s = subs.get(id);
      if (!s || s.accountId !== accountId) return false;
      s.notify = notify;
      return true;
    },
    async setCursor(id, cursorMs) {
      const s = subs.get(id);
      if (s) s.cursorMs = Math.max(s.cursorMs, cursorMs);
    },
    async addEvent(e) {
      if ([...events.values()].some((x) => x.subId === e.subId && x.key === e.key)) return null;
      const ev: CopyEvent = { ...e, id: randomUUID(), createdAt: Date.now(), resolvedAt: e.status === "pending" ? null : Date.now() };
      events.set(ev.id, ev);
      return { ...ev };
    },
    async listEvents(accountId, limit) {
      return [...events.values()].filter((e) => e.accountId === accountId).sort((a, b) => b.createdAt - a.createdAt).slice(0, limit).map((e) => ({ ...e }));
    },
    async getEvent(accountId, id) {
      const e = events.get(id);
      return e && e.accountId === accountId ? { ...e } : null;
    },
    async pendingFor(subId, market) {
      const found = [...events.values()].filter((e) => e.subId === subId && e.market === market && e.status === "pending").sort((a, b) => b.createdAt - a.createdAt)[0];
      return found ? { ...found } : null;
    },
    async mergeEvent(id, orders, px) {
      const e = events.get(id);
      if (!e || e.status !== "pending") return false;
      Object.assign(e, { orders, px, createdAt: Date.now() });
      return true;
    },
    async resolveEvent(id, status, note) {
      const e = events.get(id);
      if (!e || e.status !== "pending") return false;
      Object.assign(e, { status, note, resolvedAt: Date.now() });
      return true;
    },
    async expirePending(olderThanMs) {
      const out: CopyEvent[] = [];
      for (const e of events.values()) {
        if (e.status === "pending" && e.createdAt < olderThanMs) {
          Object.assign(e, { status: "expired", note: "The price had moved on.", resolvedAt: Date.now() });
          out.push({ ...e });
        }
      }
      return out;
    },
    async getDemo(accountId) {
      return demo.get(accountId) ?? null;
    },
    async putDemo(accountId, state) {
      demo.set(accountId, state);
    },
    async demoAccounts() {
      return [...demo].map(([accountId, state]) => ({ accountId, state }));
    },
  };
}

const parseJson = <T>(v: unknown, fallback: T): T => {
  try {
    return JSON.parse(String(v)) as T;
  } catch {
    return fallback;
  }
};

const toSub = (r: Record<string, unknown>): CopySub => ({
  id: String(r.id),
  accountId: String(r.account_id),
  mode: r.mode === "demo" ? "demo" : r.mode === "watch" ? "watch" : "live",
  wallet: String(r.wallet ?? ""),
  lead: String(r.lead),
  leadName: String(r.lead_name ?? ""),
  settings: parseJson<CopySettings>(r.settings, { sizing: "ratio", amount: 0, leverage: 5, maxEntry: 0, skip: [] }),
  confirm: r.confirm === true,
  notify: r.notify !== false,
  status: r.status === "stopped" ? "stopped" : "active",
  cursorMs: Number(r.cursor_ms),
  createdAt: new Date(String(r.created_at)).getTime(),
});

const toEvent = (r: Record<string, unknown>): CopyEvent => ({
  id: String(r.id),
  subId: String(r.sub_id),
  accountId: String(r.account_id),
  key: String(r.key),
  market: String(r.market),
  side: String(r.side),
  dir: String(r.dir),
  px: Number(r.px),
  orders: parseJson<CopyOrder[]>(r.orders, []),
  status: String(r.status) as EventStatus,
  note: String(r.note ?? ""),
  createdAt: new Date(String(r.created_at)).getTime(),
  resolvedAt: r.resolved_at ? new Date(String(r.resolved_at)).getTime() : null,
});

export function createSqlCopyStore(query: Query): CopyStore {
  const ready = () => ensureSchema(query);
  return {
    async addSub(s) {
      await ready();
      const id = randomUUID();
      const [r] = await query(
        `INSERT INTO copy_subs (id, account_id, mode, wallet, lead, lead_name, settings, confirm, notify, cursor_ms) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING *`,
        [id, s.accountId, s.mode, s.wallet, s.lead, s.leadName, JSON.stringify(s.settings), s.confirm, s.notify, s.cursorMs],
      );
      return toSub(r);
    },
    async listSubs(accountId) {
      await ready();
      return (await query(`SELECT * FROM copy_subs WHERE account_id = $1 ORDER BY created_at DESC`, [accountId])).map(toSub);
    },
    async getSub(accountId, id) {
      await ready();
      const [r] = await query(`SELECT * FROM copy_subs WHERE id = $1 AND account_id = $2`, [id, accountId]);
      return r ? toSub(r) : null;
    },
    async activeSubs() {
      await ready();
      return (await query(`SELECT * FROM copy_subs WHERE status = 'active'`)).map(toSub);
    },
    async stopSub(accountId, id) {
      await ready();
      return (await query(`UPDATE copy_subs SET status = 'stopped', stopped_at = now() WHERE id = $1 AND account_id = $2 AND status = 'active' RETURNING id`, [id, accountId])).length > 0;
    },
    async setConfirm(accountId, id, confirm) {
      await ready();
      return (await query(`UPDATE copy_subs SET confirm = $3 WHERE id = $1 AND account_id = $2 RETURNING id`, [id, accountId, confirm])).length > 0;
    },
    async setNotify(accountId, id, notify) {
      await ready();
      return (await query(`UPDATE copy_subs SET notify = $3 WHERE id = $1 AND account_id = $2 RETURNING id`, [id, accountId, notify])).length > 0;
    },
    async setCursor(id, cursorMs) {
      await ready();
      await query(`UPDATE copy_subs SET cursor_ms = GREATEST(cursor_ms, $2) WHERE id = $1`, [id, cursorMs]);
    },
    async addEvent(e) {
      await ready();
      const [r] = await query(
        `INSERT INTO copy_events (id, sub_id, account_id, key, market, side, dir, px, orders, status, note, resolved_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, CASE WHEN $10 = 'pending' THEN NULL ELSE now() END)
         ON CONFLICT (sub_id, key) DO NOTHING RETURNING *`,
        [randomUUID(), e.subId, e.accountId, e.key, e.market, e.side, e.dir, e.px, JSON.stringify(e.orders), e.status, e.note],
      );
      return r ? toEvent(r) : null;
    },
    async listEvents(accountId, limit) {
      await ready();
      return (await query(`SELECT * FROM copy_events WHERE account_id = $1 ORDER BY created_at DESC LIMIT $2`, [accountId, limit])).map(toEvent);
    },
    async getEvent(accountId, id) {
      await ready();
      const [r] = await query(`SELECT * FROM copy_events WHERE id = $1 AND account_id = $2`, [id, accountId]);
      return r ? toEvent(r) : null;
    },
    async pendingFor(subId, market) {
      await ready();
      const [r] = await query(`SELECT * FROM copy_events WHERE sub_id = $1 AND market = $2 AND status = 'pending' ORDER BY created_at DESC LIMIT 1`, [subId, market]);
      return r ? toEvent(r) : null;
    },
    async mergeEvent(id, orders, px) {
      await ready();
      return (await query(`UPDATE copy_events SET orders = $2, px = $3, created_at = now() WHERE id = $1 AND status = 'pending' RETURNING id`, [id, JSON.stringify(orders), px])).length > 0;
    },
    async resolveEvent(id, status, note) {
      await ready();
      return (await query(`UPDATE copy_events SET status = $2, note = $3, resolved_at = now() WHERE id = $1 AND status = 'pending' RETURNING id`, [id, status, note])).length > 0;
    },
    async expirePending(olderThanMs) {
      await ready();
      return (await query(`UPDATE copy_events SET status = 'expired', note = 'The price had moved on.', resolved_at = now() WHERE status = 'pending' AND created_at < to_timestamp($1 / 1000.0) RETURNING *`, [olderThanMs])).map(toEvent);
    },
    async getDemo(accountId) {
      await ready();
      const [r] = await query(`SELECT state FROM copy_demo WHERE account_id = $1`, [accountId]);
      return r ? String(r.state) : null;
    },
    async putDemo(accountId, state) {
      await ready();
      await query(`INSERT INTO copy_demo (account_id, state) VALUES ($1, $2) ON CONFLICT (account_id) DO UPDATE SET state = EXCLUDED.state, updated_at = now()`, [accountId, state]);
    },
    async demoAccounts() {
      await ready();
      return (await query(`SELECT account_id, state FROM copy_demo`)).map((r) => ({ accountId: String(r.account_id), state: String(r.state) }));
    },
  };
}

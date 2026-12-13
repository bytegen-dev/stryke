import { localQuery } from "../db/local.ts";
import { neonQuery } from "../db/query.ts";

/*
 * What the safety checks found, kept for half an hour and shared by everyone: in this server's memory, and in the database so another instance, or a server that has
 * just started, does not run the same check again. Not being able to reach the database is no reason to fail a check.
 */
export const KEEP_MS = 30 * 60_000;

export interface Kept<T> { at: number; body: T }

const memory = new Map<string, Kept<unknown>>();
// Neon when deployed, the local folder database under `next dev`, none in the tests.
const query = neonQuery() ?? localQuery();
let tableReady: Promise<unknown> | null = null;
function table(): Promise<unknown> {
  tableReady ??= query!("CREATE TABLE IF NOT EXISTS safety_cache (key text PRIMARY KEY, body jsonb NOT NULL, at bigint NOT NULL)", []).catch((e) => {
    tableReady = null;
    throw e;
  });
  return tableReady;
}

/** The answers still fresh among these keys. */
export async function loadKept<T>(keys: string[]): Promise<Map<string, Kept<T>>> {
  const since = Date.now() - KEEP_MS;
  const found = new Map<string, Kept<T>>();
  const rest: string[] = [];
  for (const k of keys) {
    const hit = memory.get(k) as Kept<T> | undefined;
    if (hit && hit.at > since) found.set(k, hit);
    else rest.push(k);
  }
  if (query && rest.length) {
    try {
      await table();
      const rows = (await query("SELECT key, body, at FROM safety_cache WHERE key = ANY($1) AND at > $2", [rest, since])) as { key: string; body: T; at: string | number }[];
      for (const r of rows) {
        const kept = { at: Number(r.at), body: r.body };
        memory.set(r.key, kept);
        found.set(r.key, kept);
      }
    } catch {
      /* checked again instead */
    }
  }
  return found;
}

export function keep(key: string, body: unknown, at = Date.now()): void {
  if (memory.size > 4_000) memory.clear();
  memory.set(key, { at, body });
  if (!query) return;
  void table()
    .then(() => query("INSERT INTO safety_cache (key, body, at) VALUES ($1, $2::jsonb, $3) ON CONFLICT (key) DO UPDATE SET body = EXCLUDED.body, at = EXCLUDED.at", [key, JSON.stringify(body), at]))
    .catch(() => {
      /* kept in memory only */
    });
}

import { parseTrader, rankTraders, type Trader, type TraderSort, type Window, WINDOWS } from "../perps/traders.ts";

const LEADERBOARD_URL = "https://stats-data.hyperliquid.xyz/Mainnet/leaderboard";
/** The leaderboard is large (tens of megabytes) and moves slowly, so it is read at most this often, in milliseconds. */
const FRESH_MS = 30 * 60_000;
/** Kept for each window and sort: far more than any screen shows, but far fewer than the 47,000 accounts. */
const KEEP = 300;

type Kept = Record<`${Window}:${TraderSort}`, Trader[]>;
interface Cached {
  at: number;
  kept: Kept;
  total: number;
  /** Every account by address, so any trader can be looked up. */
  byAddress: Map<string, Trader>;
  /** The accounts that have a name, for searching by it. */
  named: Trader[];
}
let cache: Cached | null = null;
let inFlight: Promise<Cached> | null = null;

async function load(): Promise<Cached> {
  const res = await fetch(LEADERBOARD_URL, { signal: AbortSignal.timeout(60_000), cache: "no-store" });
  if (!res.ok) throw new Error(`Hyperliquid answered ${res.status}`);
  const raw = (await res.json()) as { leaderboardRows?: unknown[] };
  const traders = (raw.leaderboardRows ?? []).map(parseTrader).filter((t): t is Trader => t !== null);
  const kept = {} as Kept;
  for (const w of WINDOWS) for (const s of ["pnl", "roi"] as const) kept[`${w}:${s}`] = rankTraders(traders, { window: w, sort: s, limit: KEEP });
  return { at: Date.now(), kept, total: traders.length, byAddress: new Map(traders.map((t) => [t.address, t])), named: traders.filter((t) => t.name) };
}

async function fresh(): Promise<Cached> {
  if (!cache || Date.now() - cache.at > FRESH_MS) {
    inFlight ??= load().finally(() => (inFlight = null));
    try {
      cache = await inFlight;
    } catch (e) {
      if (!cache) throw e;
    }
  }
  return cache!;
}

/** Traders whose name contains what was typed (best month first, at most `limit`), or the one account when an address was typed. Pure over the list given. */
export function findTraders(c: { byAddress: Map<string, Trader>; named: Trader[] }, query: string, limit = 8): Trader[] {
  const q = query.trim().toLowerCase();
  if (q.length < 2) return [];
  if (/^0x[0-9a-f]{40}$/.test(q)) {
    const t = c.byAddress.get(q);
    return t ? [t] : [{ address: q, name: "", accountValue: 0, pnl: { day: 0, week: 0, month: 0, allTime: 0 }, roi: { day: 0, week: 0, month: 0, allTime: 0 }, volume: { day: 0, week: 0, month: 0, allTime: 0 } }];
  }
  return c.named
    .filter((t) => t.name.toLowerCase().includes(q))
    .sort((a, b) => Number(b.name.toLowerCase().startsWith(q)) - Number(a.name.toLowerCase().startsWith(q)) || b.pnl.month - a.pnl.month)
    .slice(0, limit);
}

/** Search the leaderboard by a trader's name or address. */
export async function searchTraders(query: string): Promise<Trader[]> {
  return findTraders(await fresh(), query);
}

/** The best traders for a window and sort, from the leaderboard read at most every half hour. An old copy is used when a new read fails. Throws when there is none at all. */
export async function topTraders(window: Window, sort: TraderSort, limit: number): Promise<{ traders: Trader[]; total: number; at: number }> {
  const c = await fresh();
  return { traders: c.kept[`${window}:${sort}`].slice(0, limit), total: c.total, at: c.at };
}

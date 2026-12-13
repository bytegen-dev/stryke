import { NextResponse } from "next/server";
import { CHAINS, isChainId, type ChainId } from "@/lib/chain/chains.ts";
import { connectDb } from "@/lib/db.ts";
import { hashSecret } from "@/lib/hash.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { withoutDangerous } from "@/lib/safety/check.ts";
import { callerIp } from "@/lib/server/auth.ts";
import { parseTrending, type TrendingToken } from "@/lib/tokens/trending.ts";

/** How many tokens a chain's list holds. */
const LIMIT = 12;

/** DefiLlama's name for each chain whose DEX volume it totals. */
const LLAMA: Partial<Record<ChainId, string>> = { solana: "solana", ethereum: "ethereum", base: "base", bnb: "bsc", arbitrum: "arbitrum", robinhood: "robinhood", elysium: "elysium" };
/** The names the same chains go by in DefiLlama's list of value locked. */
const LLAMA_TVL: Partial<Record<ChainId, string>> = { solana: "Solana", ethereum: "Ethereum", base: "Base", bnb: "BSC", arbitrum: "Arbitrum", robinhood: "Robinhood Chain", elysium: "Elysium" };

/** Each chain's list is kept for three minutes for everyone, so many open pages cost the data source one request per chain (it allows about 30 a minute). */
const TOKENS_MS = 180_000;
/** The chain's DEX volume changes slowly: kept for fifteen minutes. */
const VOLUME_MS = 900_000;
const keptTokens = new Map<ChainId, { at: number; tokens: TrendingToken[] }>();
const keptVolume = new Map<ChainId, { at: number; volume: Volume | null }>();

/*
 * The last good list and volume of each chain are also saved in the database, so a server that has just started (or another of Vercel's instances) has them too:
 * it serves them while they are fresh instead of asking again, and serves them however old when the data source is busy, instead of nothing.
 */
const sql = connectDb();
let tableReady: Promise<void> | null = null;
function table(): Promise<void> {
  if (!sql) return Promise.reject(new Error("no database"));
  tableReady ??= (async () => {
    await sql`CREATE TABLE IF NOT EXISTS trending_cache (chain text NOT NULL, kind text NOT NULL, body jsonb NOT NULL, at bigint NOT NULL, PRIMARY KEY (chain, kind))`;
  })().catch((e) => {
    tableReady = null;
    throw e;
  });
  return tableReady;
}
async function loadSaved<T>(chain: ChainId, kind: "tokens" | "volume"): Promise<{ at: number; body: T } | null> {
  try {
    await table();
    const rows = (await sql!`SELECT body, at FROM trending_cache WHERE chain = ${chain} AND kind = ${kind}`) as { body: T; at: string | number }[];
    return rows.length ? { at: Number(rows[0].at), body: rows[0].body } : null;
  } catch {
    return null;
  }
}
function save(chain: ChainId, kind: "tokens" | "volume", body: unknown, at: number): void {
  void table()
    .then(() => sql!`INSERT INTO trending_cache (chain, kind, body, at) VALUES (${chain}, ${kind}, ${JSON.stringify(body)}::jsonb, ${at})
      ON CONFLICT (chain, kind) DO UPDATE SET body = EXCLUDED.body, at = EXCLUDED.at`)
    .catch(() => {
      /* not saving is no reason to fail the answer */
    });
}

interface Volume {
  /** Dollars traded on the chain's DEXes over the last 24 hours. */
  usd24h: number;
  /** Percent change from the 24 hours before, or null. */
  change: number | null;
  /** Dollars locked in the chain's apps, or null. */
  tvlUsd?: number | null;
}

/** One list holds every chain's value locked, so it is asked for once for all of them. */
let keptTvl: { at: number; byName: Map<string, number> } | null = null;
async function loadTvl(chain: ChainId): Promise<number | null> {
  if (!keptTvl || Date.now() - keptTvl.at >= VOLUME_MS) {
    try {
      const res = await fetch("https://api.llama.fi/v2/chains", { cache: "no-store", signal: AbortSignal.timeout(9_000) });
      if (res.ok) {
        const list = (await res.json()) as { name?: unknown; tvl?: unknown }[];
        keptTvl = { at: Date.now(), byName: new Map(list.flatMap((c) => (typeof c.name === "string" && typeof c.tvl === "number" && c.tvl > 0 ? [[c.name, c.tvl] as const] : []))) };
      }
    } catch {
      /* the last list, if there is one */
    }
  }
  return keptTvl?.byName.get(LLAMA_TVL[chain] ?? "") ?? null;
}

async function loadTokens(chain: ChainId, network: string): Promise<TrendingToken[]> {
  let k = keptTokens.get(chain);
  if (!k) {
    const saved = await loadSaved<TrendingToken[]>(chain, "tokens");
    if (saved) keptTokens.set(chain, (k = { at: saved.at, tokens: saved.body }));
  }
  if (k && Date.now() - k.at < TOKENS_MS) return k.tokens;
  const res = await trendingPools(network);
  if (!res?.ok) {
    // Busy or down: the last list read is better than none, however old.
    if (k) return k.tokens;
    throw new Error(`upstream answered ${res?.status ?? "nothing"}`);
  }
  const c = CHAINS[chain];
  // The chain's money is not a trend: its wrapped coin and its dollar stablecoins are left out.
  const skip = new Set([c.native.price.address, ...c.stables.map((s) => s.address)]);
  const tokens = parseTrending(await res.json(), LIMIT, network, skip);
  const at = Date.now();
  keptTokens.set(chain, { at, tokens });
  save(chain, "tokens", tokens, at);
  return tokens;
}

/**
 * The chain's trending pools. With a paid CoinGecko key they come from its on-chain API (the same data as GeckoTerminal's, without the public limit of about 30 requests a
 * minute); without one, or when that fails, from GeckoTerminal's public API.
 */
async function trendingPools(network: string): Promise<Response | null> {
  const path = `/networks/${network}/trending_pools?duration=1h&page=1&include=base_token`;
  const ask = (url: string, headers: Record<string, string>) => fetch(url, { headers, cache: "no-store", signal: AbortSignal.timeout(9_000) }).catch(() => null);
  const key = process.env.COINGECKO_API_KEY;
  if (key && process.env.COINGECKO_API_PLAN === "pro") {
    const res = await ask(`https://pro-api.coingecko.com/api/v3/onchain${path}`, { "x-cg-pro-api-key": key, accept: "application/json" });
    if (res?.ok) return res;
  }
  return ask(`https://api.geckoterminal.com/api/v2${path}`, { accept: "application/json;version=20230302" });
}

/** The chain's DEX volume over the last day, or null when it cannot be read (the tokens still show). */
async function loadVolume(chain: ChainId): Promise<Volume | null> {
  let k = keptVolume.get(chain);
  if (!k) {
    const saved = await loadSaved<Volume | null>(chain, "volume");
    if (saved) keptVolume.set(chain, (k = { at: saved.at, volume: saved.body }));
  }
  if (k && Date.now() - k.at < VOLUME_MS) return k.volume;
  const name = LLAMA[chain];
  let volume: Volume | null = null;
  if (name) {
    try {
      const res = await fetch(`https://api.llama.fi/overview/dexs/${name}?excludeTotalDataChart=true&excludeTotalDataChartBreakdown=true`, { signal: AbortSignal.timeout(9_000) });
      if (res.ok) {
        const j = (await res.json()) as { total24h?: unknown; change_1d?: unknown };
        if (typeof j.total24h === "number" && Number.isFinite(j.total24h)) volume = { usd24h: j.total24h, change: typeof j.change_1d === "number" && Number.isFinite(j.change_1d) ? j.change_1d : null };
      }
    } catch {
      /* no volume this time */
    }
  }
  const at = Date.now();
  // A failed read keeps the last volume known, however old, and is not tried again until the next turn.
  if (volume === null && k?.volume) {
    keptVolume.set(chain, { at, volume: k.volume });
    return k.volume;
  }
  keptVolume.set(chain, { at, volume });
  if (volume) save(chain, "volume", volume, at);
  return volume;
}

/**
 * Tokens trending on a chain right now (Solana unless another is asked for), with the chain's DEX volume over the last day: for the paper trading screen's card and the
 * Overview's trending bar.
 *
 *   GET /api/tokens/trending?chain=base   ->   { chain, tokens: TrendingToken[], volume: { usd24h, change, tvlUsd } | null }
 *
 * 400 a chain with no trending data, 429 too many, 502 the data source is unavailable.
 */
export async function GET(request: Request) {
  const limit = await hitRateLimit(`trending:${hashSecret(callerIp(request)).slice(0, 16)}`, 60, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: { "retry-after": String(limit.resetSeconds) } });
  const asked = new URL(request.url).searchParams.get("chain") ?? "solana";
  const chain: ChainId | null = isChainId(asked) ? asked : null;
  const network = chain ? CHAINS[chain].gecko : null;
  if (!chain || !network) return NextResponse.json({ error: "There is no trending list for that chain." }, { status: 400 });
  try {
    const [tokens, dex, tvlUsd] = await Promise.all([loadTokens(chain, network), loadVolume(chain), loadTvl(chain)]);
    const volume = dex && { ...dex, tvlUsd };
    // Checked as the list is served, not as it is kept: a saved list is never shown unchecked.
    return NextResponse.json({ chain, tokens: await withoutDangerous(chain, tokens), volume }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Trending tokens are unavailable right now." }, { status: 502 });
  }
}

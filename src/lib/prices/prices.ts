import type { Chain } from "../chain/chains.ts";
import { fetchRetry, isLimitError, makeLimiter, NetError, saysLimit, type Fetch, type Sleep } from "./net.ts";
import type { Candle } from "./types.ts";

/**
 * Price history for a token, in dollars, from Birdeye first and GeckoTerminal as the fallback, on whichever chain the token is on.
 *
 * Both are free-tier APIs with tight limits (Birdeye about 1 request a second, GeckoTerminal about 30 a minute), so each has its
 * own limiter, and a token costs one call (two for GeckoTerminal, which has to find the pool first). The candle size is chosen
 * so one call covers the whole stretch from the sale to now: the highest price is kept whatever the candle size, so coarser
 * candles only make the sale's own candle bigger, and that candle is left out of the fumble anyway.
 */

/** One call can return about 1000 candles; 950 leaves room for the edges. */
const MAX_CANDLES = 950;

export interface PriceSeries {
  candles: Candle[];
  /** Which provider answered. */
  source: string;
}

/**
 * A way to get a token's candles on a chain, from `fromTime` to `nowTime` (seconds). Null means "no price history for this token", or a chain the
 * provider does not index. Throws when the provider itself failed.
 */
export type CandleProvider = (chain: Chain, mint: string, fromTime: number, nowTime: number) => Promise<Candle[] | null>;

/* ------------------------------ Birdeye ------------------------------ */

const BIRDEYE_STEPS: { type: string; seconds: number }[] = [
  { type: "1m", seconds: 60 },
  { type: "5m", seconds: 300 },
  { type: "15m", seconds: 900 },
  { type: "1H", seconds: 3600 },
  { type: "4H", seconds: 14400 },
  { type: "12H", seconds: 43200 },
  { type: "1D", seconds: 86400 },
];

/** The finest candle size that covers `span` seconds in one call. The daily candle is the last resort, however long the span. */
export function birdeyeStep(span: number) {
  return BIRDEYE_STEPS.find((s) => span / s.seconds <= MAX_CANDLES) ?? BIRDEYE_STEPS[BIRDEYE_STEPS.length - 1];
}

interface BirdeyeItem {
  unixTime?: number;
  h?: number;
  l?: number;
  c?: number;
  vUsd?: number;
}

export function parseBirdeye(json: unknown): Candle[] | null {
  const body = json as { success?: boolean; data?: { items?: BirdeyeItem[] } } | null;
  if (!body || body.success === false) return null;
  const items = body.data?.items;
  if (!Array.isArray(items)) return null;
  const out: Candle[] = [];
  for (const i of items) {
    if (typeof i.unixTime !== "number" || !(i.h! > 0) || !(i.c! > 0)) continue;
    out.push({ t: i.unixTime, h: i.h!, l: i.l ?? i.h!, c: i.c!, v: i.vUsd });
  }
  return out.sort((a, b) => a.t - b.t);
}

export interface ProviderDeps {
  fetchImpl?: Fetch;
  sleep?: Sleep;
  now?: () => number;
}

export function birdeyeProvider(apiKey: string, deps: ProviderDeps = {}, minGapMs = 1100): CandleProvider {
  const fetchImpl: Fetch = deps.fetchImpl ?? ((u, i) => fetch(u, i));
  const limited = makeLimiter(minGapMs, deps.sleep, deps.now);
  return (chain, mint, fromTime, nowTime) => {
    if (!chain.dexScreener) return Promise.resolve(null); // Birdeye does not index this chain
    return limited(async () => {
      const step = birdeyeStep(nowTime - fromTime);
      const url = `https://public-api.birdeye.so/defi/ohlcv?address=${encodeURIComponent(mint)}&type=${step.type}&time_from=${Math.floor(fromTime - step.seconds)}&time_to=${Math.floor(nowTime)}`;
      const res = await fetchRetry(fetchImpl, url, { headers: { "X-API-KEY": apiKey, "x-chain": chain.dexScreener!, accept: "application/json" } }, { sleep: deps.sleep });
      if (res.status === 404) return null;
      if (!res.ok) throw new NetError(res.status, "public-api.birdeye.so", saysLimit(await res.text().catch(() => "")));
      const candles = parseBirdeye(await res.json());
      return candles && candles.length ? candles : null;
    });
  };
}

/* --------------------------- GeckoTerminal --------------------------- */

const GT_STEPS: { path: string; aggregate: number; seconds: number }[] = [
  { path: "minute", aggregate: 1, seconds: 60 },
  { path: "minute", aggregate: 5, seconds: 300 },
  { path: "minute", aggregate: 15, seconds: 900 },
  { path: "hour", aggregate: 1, seconds: 3600 },
  { path: "hour", aggregate: 4, seconds: 14400 },
  { path: "hour", aggregate: 12, seconds: 43200 },
  { path: "day", aggregate: 1, seconds: 86400 },
];

export function gtStep(span: number) {
  return GT_STEPS.find((s) => span / s.seconds <= MAX_CANDLES) ?? GT_STEPS[GT_STEPS.length - 1];
}

interface GtPoolRow {
  attributes?: { address?: string; volume_usd?: { h24?: string } };
  relationships?: { base_token?: { data?: { id?: string } } };
}

/** The pool with the most trading in the last day, and whether the token is the pool's base or quote asset (the price call must say which). */
/** Whether two token addresses are the same: EVM addresses (0x…) ignore case, as GeckoTerminal writes them in lowercase; Solana's are case-sensitive. */
const sameAddress = (a: unknown, b: string): boolean => typeof a === "string" && (b.startsWith("0x") ? a.toLowerCase() === b.toLowerCase() : a === b);

export function pickPool(json: unknown, mint: string, network = "solana"): { address: string; side: "base" | "quote" } | null {
  const rows = (json as { data?: GtPoolRow[] } | null)?.data;
  if (!Array.isArray(rows)) return null;
  const prefix = `${network}_`;
  let best: { address: string; side: "base" | "quote"; vol: number } | null = null;
  for (const r of rows) {
    const address = r.attributes?.address;
    if (!address) continue;
    const vol = Number(r.attributes?.volume_usd?.h24) || 0;
    if (best && vol <= best.vol) continue;
    const id = r.relationships?.base_token?.data?.id;
    const base = typeof id === "string" && id.startsWith(prefix) ? id.slice(prefix.length) : id;
    best = { address, side: sameAddress(base, mint) ? "base" : "quote", vol };
  }
  return best ? { address: best.address, side: best.side } : null;
}

export function parseGtCandles(json: unknown): Candle[] | null {
  const list = (json as { data?: { attributes?: { ohlcv_list?: number[][] } } } | null)?.data?.attributes?.ohlcv_list;
  if (!Array.isArray(list)) return null;
  const out: Candle[] = [];
  for (const [t, , h, l, c, v] of list) if (t > 0 && h > 0 && c > 0) out.push({ t, h, l, c, v });
  return out.sort((a, b) => a.t - b.t);
}

export function geckoProvider(deps: ProviderDeps = {}, minGapMs = 2200): CandleProvider {
  const fetchImpl: Fetch = deps.fetchImpl ?? ((u, i) => fetch(u, i));
  const limited = makeLimiter(minGapMs, deps.sleep, deps.now);
  const get = async (path: string) => {
    const res = await fetchRetry(fetchImpl, `https://api.geckoterminal.com/api/v2${path}`, { headers: { accept: "application/json" } }, { sleep: deps.sleep });
    if (res.status === 404) return null;
    if (!res.ok) throw new NetError(res.status, "api.geckoterminal.com", saysLimit(await res.text().catch(() => "")));
    return res.json() as Promise<unknown>;
  };
  return async (chain, mint, fromTime, nowTime) => {
    if (!chain.gecko) return null; // GeckoTerminal does not index this chain
    const network = chain.gecko;
    const pool = pickPool(await limited(() => get(`/networks/${network}/tokens/${encodeURIComponent(mint)}/pools`)), mint, network);
    if (!pool) return null;
    const step = gtStep(nowTime - fromTime);
    const json = await limited(() => get(`/networks/${network}/pools/${pool.address}/ohlcv/${step.path}?aggregate=${step.aggregate}&limit=1000&currency=usd&token=${pool.side}&before_timestamp=${Math.floor(nowTime + step.seconds)}`));
    const candles = parseGtCandles(json);
    return candles && candles.length ? candles : null;
  };
}

/* ------------------------------ putting them together ------------------------------ */

/** Tries each provider in turn: the first to return candles wins. A provider that fails or has nothing for the token is skipped. Null when none had it. */
export function firstOf(providers: { name: string; get: CandleProvider }[], onLimit?: (provider: string) => void) {
  return async (chain: Chain, mint: string, fromTime: number, nowTime: number): Promise<PriceSeries | null> => {
    for (const p of providers) {
      try {
        const candles = await p.get(chain, mint, fromTime, nowTime);
        if (candles && candles.length) return { candles, source: p.name };
      } catch (e) {
        /* this provider is down or limited: try the next; a limit is reported, so the page can say the system is busy */
        if (isLimitError(e)) onLimit?.(p.name);
      }
    }
    return null;
  };
}

/** The wrapped SOL address: the "token" whose dollar price is the SOL price. */
export const SOL_MINT = "So11111111111111111111111111111111111111112";

/**
 * Pyth's price history for SOL/USD (the Pro History API, which needs a key; the free key allows about 10 calls every 10 seconds). It only knows listed
 * assets, so it answers for SOL and says "none" for every other token, and the Birdeye and GeckoTerminal providers carry on from there.
 * The response is TradingView-style: parallel lists of times (seconds), highs, lows and closes.
 */
export function parsePyth(json: unknown): Candle[] | null {
  const b = json as { s?: string; t?: number[]; h?: number[]; l?: number[]; c?: number[] } | null;
  if (!b || b.s !== "ok" || !Array.isArray(b.t) || !Array.isArray(b.h) || !Array.isArray(b.c)) return null;
  const out: Candle[] = [];
  b.t.forEach((t, i) => {
    const h = b.h![i];
    const c = b.c![i];
    if (t > 0 && h > 0 && c > 0) out.push({ t, h, l: b.l?.[i] ?? h, c });
  });
  return out.sort((a, b2) => a.t - b2.t);
}

export function pythProvider(apiKey: string, deps: ProviderDeps = {}, minGapMs = 1100): CandleProvider {
  const fetchImpl: Fetch = deps.fetchImpl ?? ((u, i) => fetch(u, i));
  const limited = makeLimiter(minGapMs, deps.sleep, deps.now);
  return (chain, mint, fromTime, nowTime) => {
    if (chain.kind !== "solana" || mint !== SOL_MINT) return Promise.resolve(null);
    return limited(async () => {
      const url = `https://pyth.dourolabs.app/v1/fixed_rate@200ms/history?symbol=${encodeURIComponent("Crypto.SOL/USD")}&resolution=1&from=${Math.floor(fromTime)}&to=${Math.floor(nowTime)}`;
      const res = await fetchRetry(fetchImpl, url, { headers: { authorization: `Bearer ${apiKey}`, accept: "application/json" } }, { sleep: deps.sleep });
      if (res.status === 404) return null;
      if (!res.ok) throw new NetError(res.status, "pyth.dourolabs.app");
      const candles = parsePyth(await res.json());
      return candles && candles.length ? candles : null;
    });
  };
}

/**
 * Shares price lookups between scans. Wallets trade the same coins, and the free tiers allow about one call a second, so a coin asked for
 * twice within a few minutes should cost one call: the second scan reuses the first one's candles, and two scans asking at the same
 * moment share one call. The same address on two chains is two coins, so the chain is part of what is kept.
 *
 * A saved series answers a request that starts no earlier than it did (it covers that stretch). A request that reaches further back is
 * fetched again, from the earlier time, and replaces it. A coin with no price history at all is remembered too, but for less time, so a
 * hiccup in both providers does not hide a coin for long. Nothing is saved when the lookup throws.
 */
export function sharedPrices(inner: (chain: Chain, mint: string, from: number, now: number) => Promise<PriceSeries | null>, opts: { ttlSeconds?: number; missSeconds?: number; maxEntries?: number; clock?: () => number } = {}) {
  const ttl = (opts.ttlSeconds ?? 300) * 1000;
  const miss = (opts.missSeconds ?? 60) * 1000;
  const max = opts.maxEntries ?? 500;
  const clock = opts.clock ?? Date.now;
  const entries = new Map<string, { from: number; at: number; promise: Promise<PriceSeries | null>; settled: boolean; found: boolean }>();

  // `retry` is for someone asking again on purpose (the retry icon on a row): a coin remembered as not found is looked for again at once, instead of
  // answering "not found" for up to a minute more. A lookup still under way is joined, and a series that was found is still reused.
  return function get(chain: Chain, mint: string, from: number, now: number, retry = false): Promise<PriceSeries | null> {
    const key = `${chain.id}|${mint}`;
    const hit = entries.get(key);
    if (hit && hit.from <= from) {
      // Still being fetched, or fetched recently enough (a coin that was not found is remembered for less time).
      if (!hit.settled || (hit.found ? clock() - hit.at < ttl : !retry && clock() - hit.at < miss)) return hit.promise;
    }
    const startFrom = hit && hit.from < from ? hit.from : from;
    const entry = { from: startFrom, at: clock(), settled: false, found: false, promise: null as unknown as Promise<PriceSeries | null> };
    entry.promise = inner(chain, mint, startFrom, now).then(
      (series) => {
        entry.settled = true;
        entry.found = series !== null;
        entry.at = clock();
        return series;
      },
      (e) => {
        if (entries.get(key) === entry) entries.delete(key); // a failed lookup is not remembered
        throw e;
      },
    );
    entries.set(key, entry);
    if (entries.size > max) entries.delete(entries.keys().next().value as string); // the oldest goes first
    return entry.promise;
  };
}

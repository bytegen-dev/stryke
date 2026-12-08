/**
 * Hyperliquid's perpetual markets, read from its public info endpoint: what can be traded, at what price, with what funding and how much leverage. No key is needed and
 * nothing here signs or sends anything. Paper perps price every fill, stop and liquidation from these numbers, so practice runs on the real market.
 *
 * Two lists are read: Hyperliquid's own (crypto, "BTC") and the `xyz` exchange built on it (stocks and pre-IPO names, "xyz:TSLA", "xyz:SPCX"). Both are margined in USDC.
 */

export const HYPERLIQUID_INFO_URL = "https://api.hyperliquid.xyz/info";

/** The exchanges read, in the order their markets are listed. "" is Hyperliquid's own. */
export const PERP_DEXES = ["", "xyz"] as const;

export interface PerpMarket {
  /** Hyperliquid's name for it: "BTC", or "xyz:TSLA" for a market on another exchange. */
  name: string;
  /** What a trader calls it: "BTC", "TSLA". */
  symbol: string;
  /** "" for Hyperliquid's own list, else the exchange's name. */
  dex: string;
  /** Hyperliquid's number for the market, which orders name it by: its place in its exchange's list, plus 110000 + 10000 per exchange after the first. Absent when unknown. */
  asset?: number;
  /** How many decimals a size may have. */
  szDecimals: number;
  maxLeverage: number;
  /** The price stops and liquidations are measured against. */
  markPx: number;
  oraclePx: number;
  midPx: number | null;
  /** What a market buy and a market sell of a normal size would fill at. Null when the book is too thin to say. */
  buyPx: number | null;
  sellPx: number | null;
  /** The funding rate for one hour, as a fraction (0.0000125 is 0.00125%). Positive means longs pay shorts. */
  fundingHourly: number;
  prevDayPx: number | null;
  /** The last 24 hours' volume in dollars. */
  dayVolumeUsd: number;
  /** Open interest in dollars, at the mark price. */
  openInterestUsd: number;
  /** The fee on a market order as a fraction of its value, when it is not the default (Jupiter's is lower). */
  takerFee?: number;
}

const num = (v: unknown): number | null => {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : null;
};

/**
 * One exchange's answer to `metaAndAssetCtxs` as markets: the two lists line up by position. Delisted markets, and any without a mark price or a sane size or leverage,
 * are left out. Anything that is not the expected shape gives an empty list rather than an error.
 */
export function parseMarkets(json: unknown, dex = "", offset?: number): PerpMarket[] {
  if (!Array.isArray(json) || json.length < 2) return [];
  const universe = (json[0] as { universe?: unknown } | null)?.universe;
  const ctxs = json[1];
  if (!Array.isArray(universe) || !Array.isArray(ctxs)) return [];
  const out: PerpMarket[] = [];
  universe.forEach((raw, i) => {
    const u = raw as { name?: unknown; szDecimals?: unknown; maxLeverage?: unknown; isDelisted?: unknown } | null;
    const c = ctxs[i] as Record<string, unknown> | null | undefined;
    if (!u || !c || u.isDelisted === true || typeof u.name !== "string" || !u.name) return;
    const szDecimals = num(u.szDecimals);
    const maxLeverage = num(u.maxLeverage);
    const markPx = num(c.markPx);
    if (szDecimals === null || !Number.isInteger(szDecimals) || szDecimals < 0 || szDecimals > 10) return;
    if (maxLeverage === null || maxLeverage < 1 || maxLeverage > 200) return;
    if (markPx === null || markPx <= 0) return;
    const impact = Array.isArray(c.impactPxs) ? c.impactPxs.map(num) : [];
    const positive = (n: number | null | undefined) => (n != null && n > 0 ? n : null);
    const openInterest = num(c.openInterest) ?? 0;
    out.push({
      name: u.name,
      symbol: u.name.includes(":") ? u.name.slice(u.name.indexOf(":") + 1) : u.name,
      dex,
      ...(offset === undefined ? {} : { asset: offset + i }),
      szDecimals,
      maxLeverage: Math.floor(maxLeverage),
      markPx,
      oraclePx: positive(num(c.oraclePx)) ?? markPx,
      midPx: positive(num(c.midPx)),
      // impactPxs is [what a sell fills at, what a buy fills at].
      sellPx: positive(impact[0]),
      buyPx: positive(impact[1]),
      fundingHourly: num(c.funding) ?? 0,
      prevDayPx: positive(num(c.prevDayPx)),
      dayVolumeUsd: num(c.dayNtlVlm) ?? 0,
      openInterestUsd: openInterest * markPx,
    });
  });
  return out;
}

/** What a market order of this side fills at: the book's price for a normal size, else the middle, else the mark. */
export function fillPrice(m: PerpMarket, side: "buy" | "sell"): number {
  return (side === "buy" ? m.buyPx : m.sellPx) ?? m.midPx ?? m.markPx;
}

type Fetch = (url: string, init?: RequestInit) => Promise<Response>;

/** Reads every exchange's markets. Throws when Hyperliquid cannot be reached or answers with an error, so a caller never prices a trade from nothing. */
export async function fetchMarkets(fetcher: Fetch = fetch): Promise<PerpMarket[]> {
  const offsets = await dexOffsets(fetcher);
  const lists = await Promise.all(
    PERP_DEXES.map(async (dex) => {
      const res = await fetcher(HYPERLIQUID_INFO_URL, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(dex ? { type: "metaAndAssetCtxs", dex } : { type: "metaAndAssetCtxs" }),
        signal: AbortSignal.timeout(8_000),
        cache: "no-store",
      });
      if (!res.ok) throw new Error(`Hyperliquid answered ${res.status}`);
      return parseMarkets(await res.json(), dex, offsets.get(dex));
    }),
  );
  const all = lists.flat();
  if (all.length === 0) throw new Error("Hyperliquid gave no markets");
  return all;
}

/**
 * Where each exchange's market numbers start: 0 for Hyperliquid's own, and 110000 + 10000 per place for the exchanges built on it, in the order Hyperliquid lists them
 * (`perpDexs`, whose first entry is its own). Only Hyperliquid's own is known when the list can't be read.
 */
async function dexOffsets(fetcher: Fetch): Promise<Map<string, number>> {
  const out = new Map<string, number>([["", 0]]);
  try {
    const res = await fetcher(HYPERLIQUID_INFO_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ type: "perpDexs" }), signal: AbortSignal.timeout(8_000), cache: "no-store" });
    const list = res.ok ? ((await res.json()) as unknown) : null;
    if (Array.isArray(list)) list.slice(1).forEach((d, i) => typeof (d as { name?: unknown } | null)?.name === "string" && out.set((d as { name: string }).name, 110_000 + i * 10_000));
  } catch {
    // Hyperliquid's own markets are still numbered.
  }
  return out;
}

/** How long one read of the markets is used for, in milliseconds: prices on a paper fill are at most this old. */
export const MARKETS_TTL_MS = 5_000;

/**
 * The markets, read at most once every MARKETS_TTL_MS for the whole process, so many people opening the screen at once cost one call. A read that fails falls back to the
 * last good one for up to a minute; after that it throws.
 */
export async function getMarkets(now: number = Date.now(), fetcher: Fetch = fetch): Promise<PerpMarket[]> {
  const g = globalThis as { __perpMarkets?: { at: number; markets: PerpMarket[] }; __perpMarketsLoading?: Promise<PerpMarket[]> };
  const cached = g.__perpMarkets;
  if (cached && now - cached.at < MARKETS_TTL_MS) return cached.markets;
  g.__perpMarketsLoading ??= fetchMarkets(fetcher)
    .then((markets) => {
      g.__perpMarkets = { at: Date.now(), markets };
      return markets;
    })
    .finally(() => {
      g.__perpMarketsLoading = undefined;
    });
  try {
    return await g.__perpMarketsLoading;
  } catch (e) {
    if (cached && now - cached.at < 60_000) return cached.markets;
    throw e;
  }
}

/** A market's icon, as Hyperliquid's own app shows it: one for every market, stocks included ("xyz:TSLA"), and its own stand-in for a name it has none for. */
export const marketIcon = (name: string): string => `https://app.hyperliquid.xyz/coins/${encodeURIComponent(name)}.svg`;

/** The markets as a map by name. */
export const byName = (markets: PerpMarket[]): Map<string, PerpMarket> => new Map(markets.map((m) => [m.name, m]));

import { type LiveEvent, type LiveMarketDetail, microToDollars } from "../predict/live.ts";
import { liveEvents } from "./jupiterPredict.ts";

const BASE = "https://api.jup.ag/prediction/v1";
const RANGES: Record<string, { interval: string; bucket: number }> = { "1d": { interval: "1d", bucket: 900 }, "1w": { interval: "1w", bucket: 3_600 }, all: { interval: "max", bucket: 43_200 } };

interface RawMarket {
  marketId?: string;
  provider?: string;
  status?: string;
  title?: string;
  closeTime?: number;
  rulesPrimary?: string;
  rulesSecondary?: string;
  imageUrl?: string;
  clobTokenIds?: string[] | string;
  pricing?: { buyYesPriceUsd?: number; buyNoPriceUsd?: number; volume?: number };
}

const headers = (): HeadersInit | undefined => (process.env.JUPITER_API_KEY ? { "x-api-key": process.env.JUPITER_API_KEY } : undefined);
const clamp = (n: number) => Math.min(1, Math.max(0, n));

/** The chance of YES over time from Polymarket's public price history, for a market from Polymarket; empty for anything else or when it cannot be read. */
export async function chanceOver(raw: RawMarket, range: string): Promise<{ t: number; p: number }[]> {
  if (raw.provider !== "polymarket") return [];
  let ids = raw.clobTokenIds;
  if (typeof ids === "string") {
    try {
      ids = JSON.parse(ids) as string[];
    } catch {
      ids = [];
    }
  }
  const yes = ids?.[0];
  const r = RANGES[range] ?? RANGES.all;
  if (!yes || !/^\d+$/.test(yes)) return [];
  try {
    const res = await fetch(`https://data-api.polymarket.com/v2/prices-history?token_id=${yes}&interval=${r.interval}&bucket_seconds=${r.bucket}`, { signal: AbortSignal.timeout(8_000) });
    if (!res.ok) return [];
    const body = (await res.json()) as { data?: { timestamp?: number; price?: number }[] };
    return (body.data ?? []).flatMap((h) => (typeof h.timestamp === "number" && typeof h.price === "number" ? [{ t: h.timestamp, p: clamp(h.price) }] : []));
  } catch {
    return [];
  }
}

/** One live market with its event, rules and chance over time; null when Jupiter does not know it. */
export async function liveMarketDetail(id: string, range: string, now: number = Math.floor(Date.now() / 1000)): Promise<LiveMarketDetail | null> {
  if (!/^[A-Za-z0-9_-]{1,80}$/.test(id)) return null;
  let raw: RawMarket;
  try {
    const res = await fetch(`${BASE}/markets/${encodeURIComponent(id)}`, { headers: headers(), signal: AbortSignal.timeout(10_000) });
    if (!res.ok) return null;
    raw = JSON.parse(await res.text()) as RawMarket;
  } catch {
    return null;
  }
  if (!raw.marketId || typeof raw.pricing?.buyYesPriceUsd !== "number") return null;
  const market = { id: raw.marketId, title: raw.title ?? "", yes: clamp(microToDollars(raw.pricing.buyYesPriceUsd)), no: clamp(microToDollars(raw.pricing.buyNoPriceUsd ?? 0)), volume: raw.pricing.volume ?? 0 };
  const events = await liveEvents(now);
  const found = events?.find((e) => (e.all ?? e.markets).some((m) => m.id === market.id));
  const parent = found && { ...found, all: undefined };
  const event: LiveEvent = parent ?? { id: market.id, title: market.title, category: "other", provider: raw.provider ?? "", image: raw.imageUrl ?? null, close: raw.closeTime ?? 0, volume: market.volume, markets: [market], marketCount: 1 };
  return { event, market, rules: [raw.rulesPrimary, raw.rulesSecondary].filter(Boolean).join("\n\n"), close: raw.closeTime ?? 0, open: raw.status === "open", history: await chanceOver(raw, range) };
}

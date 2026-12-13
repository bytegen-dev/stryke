import { type LiveEvent, type LiveMarket, microToDollars, USDC_MINT } from "../predict/live.ts";

const BASE = "https://api.jup.ag/prediction/v1";
const KEEP_MS = 60_000;
/** How many markets of an event are kept, the busiest first. */
const MARKETS_PER_EVENT = 4;

interface RawMarket {
  marketId?: string;
  status?: string;
  title?: string;
  pricing?: { buyYesPriceUsd?: number; buyNoPriceUsd?: number; volume?: number };
}
interface RawEvent {
  eventId?: string;
  isActive?: boolean;
  category?: string;
  metadata?: { title?: string; imageUrl?: string; closeTime?: string; series?: string };
  volumeUsd?: number;
  markets?: (RawMarket & { provider?: string })[];
}

/** One of Jupiter's events as the app's live event, or null when it has no open market with a price. */
export function fromJupiter(r: RawEvent, now: number): LiveEvent | null {
  const markets: LiveMarket[] = (r.markets ?? [])
    .filter((m) => m.status === "open" && m.marketId && typeof m.pricing?.buyYesPriceUsd === "number")
    .map((m) => ({ id: m.marketId as string, title: m.title ?? "", yes: Math.min(1, Math.max(0, microToDollars(m.pricing?.buyYesPriceUsd ?? 0))), no: Math.min(1, Math.max(0, microToDollars(m.pricing?.buyNoPriceUsd ?? 0))), volume: microToDollars(m.pricing?.volume ?? 0) }));
  const close = Math.floor(Date.parse(r.metadata?.closeTime ?? "") / 1000);
  if (!r.eventId || !r.metadata?.title || markets.length === 0 || r.isActive === false || (Number.isFinite(close) && close <= now)) return null;
  markets.sort((a, b) => b.volume - a.volume);
  return {
    id: r.eventId,
    title: r.metadata.title,
    category: r.category ?? "other",
    provider: r.markets?.[0]?.provider ?? r.metadata.series ?? "",
    image: r.metadata.imageUrl ?? null,
    close: Number.isFinite(close) ? close : 0,
    volume: microToDollars(r.volumeUsd ?? 0),
    markets: markets.slice(0, MARKETS_PER_EVENT),
    all: markets,
    marketCount: markets.length,
  };
}

let kept: { at: number; events: LiveEvent[] } | null = null;

/** Jupiter's trending prediction events with their markets and prices (its public API; a key from JUPITER_API_KEY is used when set), kept a minute. When it cannot be read, the last list is used. */
export async function liveEvents(now: number = Math.floor(Date.now() / 1000)): Promise<LiveEvent[] | null> {
  if (kept && Date.now() - kept.at < KEEP_MS) return kept.events;
  try {
    const key = process.env.JUPITER_API_KEY;
    const res = await fetch(`${BASE}/events?filter=trending&includeMarkets=true&start=0&end=60`, { headers: key ? { "x-api-key": key } : undefined, signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = (await res.json()) as { data?: RawEvent[] };
    kept = { at: Date.now(), events: (body.data ?? []).flatMap((r) => fromJupiter(r, now) ?? []) };
  } catch (e) {
    console.error("predict: could not read Jupiter's markets:", e instanceof Error ? e.message : "unknown error");
    if (!kept) return null;
  }
  return kept?.events ?? null;
}

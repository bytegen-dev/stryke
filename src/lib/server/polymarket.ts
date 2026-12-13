import { POLY_ID_BASE } from "../predict/program.ts";
import type { PredictMarket } from "../predict/markets.ts";

const GAMMA = "https://gamma-api.polymarket.com/markets";
/** How long the list is kept before it is read again. */
const KEEP_MS = 60_000;
/** The depth a question's practice pool has before it is opened on the chain, in dollars. */
const PRACTICE_DEPTH = 1_300;

interface Row {
  id?: string;
  question?: string;
  description?: string;
  endDate?: string;
  startDate?: string;
  outcomes?: string;
  outcomePrices?: string;
  volumeNum?: number;
  image?: string;
  resolutionSource?: string;
  slug?: string;
  closed?: boolean;
  active?: boolean;
  acceptingOrders?: boolean;
  events?: { slug?: string; id?: string; title?: string }[];
  groupItemTitle?: string;
}

const has = (text: string, words: string[]) => words.some((w) => new RegExp(`\\b${w}\\b`, "i").test(text));

/** A rough shelf for a question, from its words. */
export function categoryOf(text: string): PredictMarket["category"] {
  if (has(text, ["bitcoin", "btc", "ethereum", "eth", "solana", "sol", "crypto", "token", "etf", "dogecoin", "xrp", "stablecoin", "airdrop", "memecoin"])) return "crypto";
  if (has(text, ["nba", "nfl", "mlb", "nhl", "fifa", "uefa", "world cup", "super bowl", "champions league", "premier league", "grand prix", "playoffs", "stanley cup", "wimbledon", "olympics", "vs", "win the"])) return "sports";
  if (has(text, ["president", "election", "trump", "biden", "senate", "congress", "fed", "rate", "minister", "war", "ceasefire", "tariff", "vote", "governor", "nominee", "poll", "ukraine", "russia", "israel", "china", "supreme court"])) return "politics";
  return "other";
}

/** One Polymarket question as the app's market, with Polymarket's chance as its own until a practice pool is opened for it. Null when it is not a plain open yes/no question. */
export function fromPolymarket(r: Row, now: number): PredictMarket | null {
  try {
    const outcomes = JSON.parse(r.outcomes ?? "[]") as string[];
    const prices = JSON.parse(r.outcomePrices ?? "[]") as string[];
    if (outcomes.length !== 2 || outcomes[0] !== "Yes" || outcomes[1] !== "No") return null;
    const chance = Number(prices[0]);
    const end = Math.floor(Date.parse(r.endDate ?? "") / 1000);
    if (!r.id || !r.question || !Number.isFinite(chance) || !Number.isFinite(end) || end <= now + 3_600 || r.closed || r.active === false) return null;
    const start = Math.floor(Date.parse(r.startDate ?? "") / 1000);
    const event = r.events?.[0]?.slug ?? r.slug;
    const text = `${r.question} ${r.slug ?? ""}`.replace(/-/g, " ");
    return {
      id: String(POLY_ID_BASE + BigInt(r.id)),
      question: r.question,
      subject: "Polymarket",
      category: categoryOf(text),
      chance: Math.min(0.999, Math.max(0.001, chance)),
      L0: PRACTICE_DEPTH,
      start: Number.isFinite(start) ? Math.min(start, now - 86_400) : now - 86_400,
      end,
      volume: Math.round(r.volumeNum ?? 0),
      traders: 0,
      rules: [r.description?.slice(0, 600), r.resolutionSource ? `Source: ${r.resolutionSource}` : ""].filter(Boolean).join(" "),
      image: r.image,
      ...(r.events?.[0]?.id && r.events[0].title && r.groupItemTitle ? { group: { id: r.events[0].id, title: r.events[0].title, option: r.groupItemTitle } } : {}),
      source: { name: "Polymarket", url: event ? `https://polymarket.com/event/${event}` : "https://polymarket.com", chance },
    };
  } catch {
    return null;
  }
}

let kept: { at: number; markets: PredictMarket[] } | null = null;

/** The open yes/no questions on Polymarket with the most trading lately (its public API, no key), kept a minute. When it cannot be read, the last list is used. */
export async function polymarketMarkets(now: number = Math.floor(Date.now() / 1000)): Promise<PredictMarket[]> {
  if (kept && Date.now() - kept.at < KEEP_MS) return kept.markets;
  try {
    const res = await fetch(`${GAMMA}?active=true&closed=false&limit=300&order=volume24hr&ascending=false`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(8_000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const rows = (await res.json()) as Row[];
    kept = { at: Date.now(), markets: rows.flatMap((r) => fromPolymarket(r, now) ?? []) };
  } catch (e) {
    console.error("predict: could not read Polymarket:", e instanceof Error ? e.message : "unknown error");
    if (!kept) return [];
  }
  return kept?.markets ?? [];
}

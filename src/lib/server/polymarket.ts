import { POLY_ID_BASE, type PredictMarket } from "../predict/markets.ts";

const GAMMA = "https://gamma-api.polymarket.com/markets";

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
  bestBid?: number;
  bestAsk?: number;
  umaResolutionStatus?: string | null;
  clobTokenIds?: string;
}

const has = (text: string, words: string[]) => words.some((w) => new RegExp(`\\b${w}\\b`, "i").test(text));

/** A rough shelf for a question, from its words. */
export function categoryOf(text: string): PredictMarket["category"] {
  if (has(text, ["bitcoin", "btc", "ethereum", "eth", "solana", "sol", "crypto", "token", "etf", "dogecoin", "xrp", "stablecoin", "airdrop", "memecoin"])) return "crypto";
  if (has(text, ["nba", "nfl", "mlb", "nhl", "fifa", "uefa", "world cup", "super bowl", "champions league", "premier league", "grand prix", "playoffs", "stanley cup", "wimbledon", "olympics", "vs", "win the"])) return "sports";
  if (has(text, ["president", "election", "trump", "biden", "senate", "congress", "fed", "rate", "minister", "war", "ceasefire", "tariff", "vote", "governor", "nominee", "poll", "ukraine", "russia", "israel", "china", "supreme court"])) return "politics";
  return "other";
}

/** How a question came out, once Polymarket has resolved it: a side, or "void" when both pay half. Null while it is open, or while the result is proposed or disputed. */
export function outcomeOf(r: Row): "yes" | "no" | "void" | null {
  if (!r.closed || (r.umaResolutionStatus && r.umaResolutionStatus !== "resolved")) return null;
  const prices = r.outcomePrices;
  if (!prices) return null;
  try {
    const [yes, no] = (JSON.parse(prices) as string[]).map(Number);
    return yes === 1 && no === 0 ? "yes" : yes === 0 && no === 1 ? "no" : yes === 0.5 && no === 0.5 ? "void" : null;
  } catch {
    return null;
  }
}

/** A round stops taking demo orders this long before it ends, when its result is all but known. */
export const ROUND_CUTOFF_SECONDS = 30;

/** The best bid and ask for the first answer (Up), from Polymarket's live order book. Its market summary lags far behind on a round of a few minutes. */
async function bookOf(clobTokenIds: string): Promise<{ bid?: number; ask?: number }> {
  const token = (JSON.parse(clobTokenIds) as string[])[0];
  const res = await fetch(`https://clob.polymarket.com/book?token_id=${encodeURIComponent(token ?? "")}`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(8_000), cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const book = (await res.json()) as { bids?: { price: string }[]; asks?: { price: string }[] };
  const bids = (book.bids ?? []).map((x) => Number(x.price));
  const asks = (book.asks ?? []).map((x) => Number(x.price));
  return { ...(bids.length ? { bid: Math.max(...bids) } : {}), ...(asks.length ? { ask: Math.min(...asks) } : {}) };
}

/**
 * One Polymarket question as the app's market, at Polymarket's own odds. Null when it is not a plain yes/no question, or (unless `held`, for a question someone holds
 * shares in) not open.
 */
export function fromPolymarket(r: Row, now: number, held = false): PredictMarket | null {
  try {
    const outcomes = JSON.parse(r.outcomes ?? "[]") as string[];
    const prices = JSON.parse(r.outcomePrices ?? "[]") as string[];
    const upDown = outcomes[0] === "Up" && outcomes[1] === "Down";
    if (outcomes.length !== 2 || (!upDown && (outcomes[0] !== "Yes" || outcomes[1] !== "No"))) return null;
    const chance = Number(prices[0]);
    const end = Math.floor(Date.parse(r.endDate ?? "") / 1000);
    if (!r.id || !r.question || !Number.isFinite(chance) || !Number.isFinite(end)) return null;
    if (!held && (end <= now + 3_600 || r.closed || r.active === false)) return null;
    const start = Math.floor(Date.parse(r.startDate ?? "") / 1000);
    const event = r.events?.[0]?.slug ?? r.slug;
    const text = `${r.question} ${r.slug ?? ""}`.replace(/-/g, " ");
    return {
      id: String(POLY_ID_BASE + BigInt(r.id)),
      question: r.question,
      subject: "Polymarket",
      category: categoryOf(text),
      chance: Math.min(0.999, Math.max(0.001, chance)),
      ...(r.bestBid !== undefined ? { bid: r.bestBid } : {}),
      ...(r.bestAsk !== undefined ? { ask: r.bestAsk } : {}),
      ...(outcomeOf(r) ? { winner: outcomeOf(r)! } : {}),
      start: Number.isFinite(start) ? Math.min(start, now - 86_400) : now - 86_400,
      end,
      volume: Math.round(r.volumeNum ?? 0),
      traders: 0,
      rules: [r.description?.slice(0, 600), r.resolutionSource ? `Source: ${r.resolutionSource}` : ""].filter(Boolean).join(" "),
      image: r.image,
      ...(upDown ? { upDown } : {}),
      ...(r.events?.[0]?.id && r.events[0].title && r.groupItemTitle ? { group: { id: r.events[0].id, title: r.events[0].title, option: r.groupItemTitle } } : {}),
      source: { name: "Polymarket", url: event ? `https://polymarket.com/event/${event}` : "https://polymarket.com", chance },
    };
  } catch {
    return null;
  }
}

/** One question by the app's number for it, read now, whether or not it is still open. `tradable` is false once it is closed, ended or not taking orders. */
export async function polymarketById(id: string, now: number = Math.floor(Date.now() / 1000)): Promise<{ market: PredictMarket; tradable: boolean } | null> {
  if (!/^\d{1,19}$/.test(id) || BigInt(id) <= POLY_ID_BASE) return null;
  const res = await fetch(`${GAMMA}/${(BigInt(id) - POLY_ID_BASE).toString()}`, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(8_000), cache: "no-store" });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const row = (await res.json()) as Row;
  const market = fromPolymarket(row, now, true);
  if (!market) return null;
  const open = !row.closed && row.active !== false && row.acceptingOrders !== false && market.end > now;
  if (!market.upDown || !open) return { market, tradable: open };
  // A round is priced from the order book, and only while both sides of it are quoted.
  const { bid, ask } = await bookOf(row.clobTokenIds ?? "[]");
  const quoted = bid !== undefined && ask !== undefined;
  const chance = quoted ? Math.min(0.999, Math.max(0.001, (bid + ask) / 2)) : market.chance;
  return { market: { ...market, chance, bid, ask }, tradable: quoted && market.end > now + ROUND_CUTOFF_SECONDS };
}

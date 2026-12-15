import type { Headline } from "./cryptopanic.ts";

/**
 * Crypto headlines from the publishers' own free RSS feeds: no key, no account. A feed that fails is skipped, so the others still answer. Headlines are written by others
 * and may be wrong or aimed at a model, so only short plain titles are kept (see `get_news`).
 */

export const FEEDS = [
  { source: "Cointelegraph", url: "https://cointelegraph.com/rss" },
  { source: "Decrypt", url: "https://decrypt.co/feed" },
  { source: "The Block", url: "https://www.theblock.co/rss.xml" },
  { source: "CoinDesk", url: "https://www.coindesk.com/arc/outboundfeeds/rss/" },
];

/** What a coin is called in a headline, besides its ticker. */
const NAMES: Record<string, string[]> = {
  BTC: ["bitcoin"],
  ETH: ["ethereum", "ether"],
  SOL: ["solana"],
  XRP: ["ripple"],
  BNB: ["binance"],
  DOGE: ["dogecoin"],
  ADA: ["cardano"],
  AVAX: ["avalanche"],
  LINK: ["chainlink"],
  HYPE: ["hyperliquid"],
  SUI: [],
  TON: ["toncoin"],
  TRX: ["tron"],
  LTC: ["litecoin"],
  DOT: ["polkadot"],
};

const MAX_TITLE = 160;
const CACHE_MS = 5 * 60_000;

const decode = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]*>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/\s+/g, " ")
    .trim();

const tag = (item: string, name: string) => item.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i"))?.[1] ?? "";

/** The items of one RSS feed, newest first. */
export function parseFeed(xml: string, source: string): Headline[] {
  const out: Headline[] = [];
  for (const m of xml.matchAll(/<item[\s>][\s\S]*?<\/item>/gi)) {
    const title = decode(tag(m[0], "title")).slice(0, MAX_TITLE);
    const at = Date.parse(decode(tag(m[0], "pubDate")));
    const link = decode(tag(m[0], "link"));
    if (title && Number.isFinite(at)) out.push({ title, source, at: Math.floor(at / 1000), important: 0, positive: 0, negative: 0, ...(/^https:\/\/[^\s"<>]+$/.test(link) ? { url: link } : {}) });
  }
  return out.sort((a, b) => b.at - a.at);
}

/** Whether a headline is about a coin: its name, or its ticker as a word of its own ("SOL", not "console"). */
export function mentions(title: string, ticker: string): boolean {
  const t = ticker.toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!t) return true;
  if (new RegExp(`\\b${t}\\b`).test(title)) return true;
  return (NAMES[t] ?? []).some((n) => new RegExp(`\\b${n}\\b`, "i").test(title));
}

/** The newest headlines from all the feeds, for one coin or (with none) all, at most `limit`. */
export async function fetchRssHeadlines(currency: string | null, limit = 8, fetcher: typeof fetch = fetch, now = Date.now()): Promise<Headline[]> {
  const g = globalThis as { __newsFeeds?: { at: number; rows: Headline[] } };
  let rows = g.__newsFeeds && fetcher === fetch && now - g.__newsFeeds.at < CACHE_MS ? g.__newsFeeds.rows : null;
  if (!rows) {
    const got = await Promise.allSettled(
      FEEDS.map(async (f) => {
        const res = await fetcher(f.url, { headers: { "user-agent": "Mozilla/5.0 (compatible; StrykeCoTrader)", accept: "application/rss+xml, application/xml, text/xml" }, signal: AbortSignal.timeout(6_000) });
        if (!res.ok) throw new Error(`feed ${res.status}`);
        return parseFeed(await res.text(), f.source);
      }),
    );
    rows = got.flatMap((r) => (r.status === "fulfilled" ? r.value : [])).sort((a, b) => b.at - a.at);
    if (!rows.length) throw new Error("no feed answered");
    if (fetcher === fetch) g.__newsFeeds = { at: now, rows };
  }
  return (currency ? rows.filter((h) => mentions(h.title, currency)) : rows).slice(0, limit);
}

/** Google News as an RSS search: fresh, any topic, no key. Its titles end with " - Publisher", which becomes the source. */
export function parseGoogleNews(xml: string): Headline[] {
  return parseFeed(xml, "").map((h) => {
    const cut = h.title.lastIndexOf(" - ");
    return cut > 10 ? { ...h, title: h.title.slice(0, cut).trim(), source: h.title.slice(cut + 3).trim().slice(0, 40) } : { ...h, source: "Google News" };
  });
}

/** What to search Google News for: a coin by its name where it has a well known one, else the words given; with nothing, crypto in general. */
export function newsQuery(term: string | null): string {
  const t = (term ?? "").trim().slice(0, 60);
  if (!t) return "crypto OR bitcoin when:1d";
  const names = NAMES[t.toUpperCase()];
  const subject = names?.length ? `${names[0]} OR ${t.toUpperCase()}` : /^[A-Za-z0-9]{2,6}$/.test(t) ? `${t.toUpperCase()} crypto` : t;
  return `(${subject}) crypto when:3d`;
}

async function fetchGoogleNews(term: string | null, fetcher: typeof fetch): Promise<Headline[]> {
  const url = new URL("https://news.google.com/rss/search");
  url.searchParams.set("q", newsQuery(term));
  url.searchParams.set("hl", "en-US");
  url.searchParams.set("gl", "US");
  url.searchParams.set("ceid", "US:en");
  const res = await fetcher(url, { headers: { "user-agent": "Mozilla/5.0 (compatible; StrykeCoTrader)" }, signal: AbortSignal.timeout(6_000) });
  if (!res.ok) throw new Error(`google news ${res.status}`);
  return parseGoogleNews(await res.text());
}

/** The newest headlines on a coin or topic from Google News and the publishers' feeds together, without repeats, at most `limit`. */
export async function fetchNews(term: string | null, limit = 8, fetcher: typeof fetch = fetch): Promise<Headline[]> {
  const [google, feeds] = await Promise.allSettled([fetchGoogleNews(term, fetcher), fetchRssHeadlines(term, 30, fetcher)]);
  const rows = [...(google.status === "fulfilled" ? google.value : []), ...(feeds.status === "fulfilled" ? feeds.value : [])];
  if (!rows.length && google.status === "rejected" && feeds.status === "rejected") throw new Error("no news source answered");
  const seen = new Set<string>();
  return rows
    .sort((a, b) => b.at - a.at)
    .filter((h) => {
      const k = h.title.toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 40);
      return seen.has(k) ? false : (seen.add(k), true);
    })
    .slice(0, limit);
}

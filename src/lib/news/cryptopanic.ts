/**
 * Crypto news from CryptoPanic's developer API (a key is needed: CRYPTOPANIC_API_KEY). A headline is written by someone else and may be wrong or aimed at a model, so only
 * short plain fields are kept and the CoTrader is told to treat them as unverified. Nothing here signs or sends anything.
 */

export interface Headline {
  title: string;
  source: string;
  /** Seconds since 1970. */
  at: number;
  /** Readers' votes: how many marked it important, positive and negative. */
  important: number;
  positive: number;
  negative: number;
  /** Where to read it, when the source says (https only). */
  url?: string;
}

const URL_DEFAULT = "https://cryptopanic.com/api/developer/v2/posts/";
const MAX_TITLE = 160;

export const newsConfigured = (env: Record<string, string | undefined> = process.env): boolean => Boolean((env.CRYPTOPANIC_API_KEY ?? "").trim());

/** Reads what the feed returned, dropping anything that is not a headline. */
export function parseHeadlines(json: unknown, limit = 8): Headline[] {
  const rows = (json as { results?: unknown })?.results;
  if (!Array.isArray(rows)) return [];
  const out: Headline[] = [];
  for (const r of rows as Record<string, unknown>[]) {
    const title = typeof r?.title === "string" ? r.title.replace(/\s+/g, " ").trim().slice(0, MAX_TITLE) : "";
    const at = Date.parse(String(r?.published_at ?? r?.created_at ?? ""));
    if (!title || !Number.isFinite(at)) continue;
    const src = r.source as { title?: unknown } | undefined;
    const v = (r.votes ?? {}) as Record<string, unknown>;
    const n = (k: string) => (Number.isFinite(Number(v[k])) ? Number(v[k]) : 0);
    out.push({ title, source: typeof src?.title === "string" ? src.title.slice(0, 40) : typeof r.domain === "string" ? r.domain.slice(0, 40) : "", at: Math.floor(at / 1000), important: n("important"), positive: n("positive"), negative: n("negative") });
    if (out.length >= limit) break;
  }
  return out;
}

/** The latest headlines for a coin (its ticker, like "BTC"), or the hot ones across crypto when none is named. */
export async function fetchHeadlines(currency: string | null, env: Record<string, string | undefined> = process.env, fetcher: typeof fetch = fetch): Promise<Headline[]> {
  const key = (env.CRYPTOPANIC_API_KEY ?? "").trim();
  if (!key) throw new Error("no key");
  const url = new URL(env.CRYPTOPANIC_URL?.trim() || URL_DEFAULT);
  url.searchParams.set("auth_token", key);
  url.searchParams.set("public", "true");
  if (currency) url.searchParams.set("currencies", currency.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10));
  else url.searchParams.set("filter", "hot");
  const res = await fetcher(url, { signal: AbortSignal.timeout(8_000) });
  if (!res.ok) throw new Error(`news ${res.status}`);
  return parseHeadlines(await res.json());
}

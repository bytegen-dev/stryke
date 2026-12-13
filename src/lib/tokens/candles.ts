import { cachedJson, UpstreamError } from "./fetch.ts";

/*
 * A pool's candles. With a paid CoinGecko key they come from its on-chain API (the same data as GeckoTerminal's, without the public limit of about 30 requests a minute);
 * without one, or when that fails, from GeckoTerminal's public API. The last answer for each request is kept, and served when both fail: a slightly old chart is better
 * than losing ours for another site's.
 */
const last = new Map<string, unknown>();

export async function poolCandles(path: string, ttlMs: number): Promise<unknown> {
  const key = process.env.COINGECKO_API_KEY;
  const paid = key && process.env.COINGECKO_API_PLAN === "pro" ? key : null;
  try {
    const value = await (paid
      ? cachedJson(`https://pro-api.coingecko.com/api/v3/onchain${path}`, ttlMs, { "x-cg-pro-api-key": paid }).catch(() => cachedJson(`https://api.geckoterminal.com/api/v2${path}`, ttlMs))
      : cachedJson(`https://api.geckoterminal.com/api/v2${path}`, ttlMs));
    if (last.size > 300) last.clear();
    last.set(path, value);
    return value;
  } catch (e) {
    if (last.has(path)) return last.get(path);
    throw e instanceof UpstreamError ? e : new UpstreamError(502);
  }
}

import { NextResponse } from "next/server";
import { hashSecret } from "@/lib/hash.ts";
import { getMarkets } from "@/lib/perps/markets.ts";
import { pickTokenized, premiumPct, usMarketOpen, type DexSearchPair } from "@/lib/research/premium.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { callerIp } from "@/lib/server/auth.ts";
import { cachedJson } from "@/lib/tokens/fetch.ts";

const NO_STORE = { "cache-control": "no-store" };
const MAX_TICKERS = 8;

/**
 * Tokenized stocks on Solana against a reference price: for the busiest stock markets on Hyperliquid's xyz exchange, the deepest Solana pool of a token named like the ticker with an x
 * (TSLAx), and how far its price is from the market's oracle price.
 *
 *   GET /api/research/premium   ->   { marketOpen, rows: [{ ticker, referencePx, token: TokenizedQuote | null, premiumPct }] }
 */
export async function GET(request: Request) {
  const limit = await hitRateLimit(`research-premium:${hashSecret(callerIp(request)).slice(0, 16)}`, 10, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: { ...NO_STORE, "retry-after": String(limit.resetSeconds) } });
  try {
    const stocks = (await getMarkets())
      .filter((m) => m.name.startsWith("xyz:") && /^[A-Z]{1,5}$/.test(m.name.slice(4)) && m.oraclePx > 0)
      .sort((a, b) => b.openInterestUsd - a.openInterestUsd)
      .slice(0, MAX_TICKERS);
    const rows = await Promise.all(
      stocks.map(async (m) => {
        const ticker = m.name.slice(4);
        const found = await cachedJson<{ pairs?: DexSearchPair[] | null }>(`https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(`${ticker}x`)}`, 60_000).catch(() => null);
        const token = pickTokenized(found?.pairs ?? [], ticker);
        return { ticker, referencePx: m.oraclePx, token, premiumPct: token ? premiumPct(token.priceUsd, m.oraclePx) : null };
      }),
    );
    return NextResponse.json({ marketOpen: usMarketOpen(new Date()), rows }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "The prices are unavailable right now. Try again in a moment." }, { status: 502, headers: NO_STORE });
  }
}

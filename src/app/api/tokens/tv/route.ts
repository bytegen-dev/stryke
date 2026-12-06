import { NextResponse } from "next/server";
import { isChainId } from "@/lib/chain/chains.ts";
import { hashSecret } from "@/lib/hash.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { callerIp } from "@/lib/server/auth.ts";
import { isEvm, isMint } from "@/lib/tokens/search.ts";

const NO_STORE = { "cache-control": "no-store" };
const KEEP_MS = 10 * 60_000;
const kept = new Map<string, { at: number; symbol: string | null }>();

interface TvResult {
  symbol?: string;
  exchange?: string;
  prefix?: string;
  type?: string;
  description?: string;
}

/** The result to chart: the first one priced in dollars (TradingView's own index of the token, else the busiest pool it lists). */
function pickSymbol(results: TvResult[]): string | null {
  const usd = results.find((r) => r.type === "spot" && typeof r.symbol === "string" && /(USD|\.USD)$/.test(r.symbol));
  if (!usd?.symbol) return null;
  const venue = usd.prefix ?? usd.exchange;
  return venue ? `${venue}:${usd.symbol}` : null;
}

/**
 * The name TradingView charts a token under, found by the token's address (TradingView lists the big pools on the chains it covers, and an index price for the large tokens):
 *
 *   GET ?address=<token>&chain=base   ->   { symbol: "UNISWAP3BASE:BRETTWETH_BA3F94.USD" | null }
 *
 * `symbol` is null for a token TradingView does not list (the page then shows DexScreener's chart). 400 not an address, 429 too many, 502 TradingView is unavailable.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const address = (params.get("address") ?? "").trim();
  const chain = params.get("chain") ?? "solana";
  if (!isChainId(chain) || !(chain === "solana" ? isMint(address) : isEvm(address))) return NextResponse.json({ error: "That isn't a token address." }, { status: 400, headers: NO_STORE });
  // The token's busiest pool, when the page knows it: TradingView lists many tokens only by their pool, so it is asked for that when the token's own address finds nothing.
  const poolParam = (params.get("pool") ?? "").trim();
  const pool = /^(0x)?[0-9a-fA-F]{40,64}$|^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(poolParam) ? poolParam : "";
  const id = `${chain}:${address.toLowerCase()}:${pool.toLowerCase()}`;
  const hit = kept.get(id);
  if (hit && Date.now() - hit.at < KEEP_MS) return NextResponse.json({ symbol: hit.symbol }, { headers: NO_STORE });
  const limit = await hitRateLimit(`token-tv:${hashSecret(callerIp(request)).slice(0, 16)}`, 60, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: { ...NO_STORE, "retry-after": String(limit.resetSeconds) } });
  try {
    let symbol: string | null = null;
    for (const text of pool ? [address, pool] : [address]) {
      const res = await fetch(`https://symbol-search.tradingview.com/symbol_search/v3/?text=${encodeURIComponent(text)}&hl=1&lang=en&domain=production`, {
        headers: { origin: "https://www.tradingview.com", referer: "https://www.tradingview.com/" },
        signal: AbortSignal.timeout(8_000),
        cache: "no-store",
      });
      if (!res.ok) return NextResponse.json({ error: "TradingView is unavailable right now." }, { status: 502, headers: NO_STORE });
      const j = (await res.json().catch(() => null)) as { symbols?: TvResult[] } | null;
      symbol = pickSymbol(j?.symbols ?? []);
      if (symbol) break;
    }
    if (kept.size > 500) kept.clear();
    kept.set(id, { at: Date.now(), symbol });
    return NextResponse.json({ symbol }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "TradingView is unavailable right now." }, { status: 502, headers: NO_STORE });
  }
}

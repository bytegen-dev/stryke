import { NextResponse } from "next/server";
import { hashSecret } from "@/lib/hash.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { callerIp } from "@/lib/server/auth.ts";
import { cachedJson } from "@/lib/tokens/fetch.ts";
import { BATCH_MAX, buildBriefs } from "@/lib/tokens/batch.ts";
import type { DexPair } from "@/lib/tokens/info.ts";
import { isMint } from "@/lib/tokens/search.ts";

/**
 * The name, ticker, picture, price and market cap of up to 30 Solana tokens at once, for the tables.
 *
 *   GET /api/tokens/batch?mints=<mint>,<mint>   ->   { tokens: { [mint]: TokenBrief } }
 *
 * A token with no trading pool is simply missing from the answer. 400 no valid address, 429 too many, 502 the data source is unavailable.
 */
export async function GET(request: Request) {
  const mints = [...new Set((new URL(request.url).searchParams.get("mints") ?? "").split(",").map((m) => m.trim()).filter(isMint))].slice(0, BATCH_MAX);
  if (mints.length === 0) return NextResponse.json({ error: "Send at least one token address." }, { status: 400 });
  const limit = await hitRateLimit(`token-batch:${hashSecret(callerIp(request)).slice(0, 16)}`, 60, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: { "retry-after": String(limit.resetSeconds) } });
  try {
    const pairs = await cachedJson<DexPair[] | { pairs?: DexPair[] | null }>(`https://api.dexscreener.com/tokens/v1/solana/${mints.join(",")}`, 20_000);
    return NextResponse.json({ tokens: buildBriefs(Array.isArray(pairs) ? pairs : pairs.pairs, mints) }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Token details are unavailable right now." }, { status: 502 });
  }
}

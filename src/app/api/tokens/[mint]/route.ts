import { NextResponse } from "next/server";
import { hashSecret } from "@/lib/hash.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { callerIp } from "@/lib/server/auth.ts";
import { cachedJson } from "@/lib/tokens/fetch.ts";
import { buildTokenInfo, type DexPair } from "@/lib/tokens/info.ts";
import { isMint } from "@/lib/tokens/search.ts";
import { chainOf, isChainId } from "@/lib/chain/chains.ts";

/**
 * A token's details: name, price, changes, market cap, liquidity, volume, links and its deepest pool. Solana unless `chain` names another.
 *
 *   GET /api/tokens/<mint>[?chain=base]   ->   { info: TokenInfo }
 *
 * 400 not a token address on that chain, 404 no pool found for it, 429 too many, 502 the data source is unavailable.
 */
export async function GET(request: Request, ctx: { params: Promise<{ mint: string }> }) {
  const { mint } = await ctx.params;
  const asked = new URL(request.url).searchParams.get("chain") ?? "solana";
  if (!isChainId(asked)) return NextResponse.json({ error: "That chain isn't supported." }, { status: 400 });
  const chain = chainOf(asked);
  if (asked === "solana" ? !isMint(mint) : !chain.isAddress(mint)) return NextResponse.json({ error: `That isn't a ${chain.label} token address.` }, { status: 400 });
  if (!chain.dexScreener) return NextResponse.json({ error: `Token details aren't available on ${chain.label} yet.` }, { status: 404 });
  const limit = await hitRateLimit(`token-info:${hashSecret(callerIp(request)).slice(0, 16)}`, 90, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: { "retry-after": String(limit.resetSeconds) } });
  try {
    // The same DexScreener lookup as the batch route (and so the trending lists and demo positions), cached as briefly, so a token has one price wherever it is shown.
    const d = await cachedJson<DexPair[] | { pairs?: DexPair[] | null }>(`https://api.dexscreener.com/tokens/v1/${chain.dexScreener}/${mint}`, 5_000);
    const info = buildTokenInfo(Array.isArray(d) ? d : d.pairs, mint, chain.dexScreener);
    if (!info) return NextResponse.json({ error: "No trading pool was found for this token." }, { status: 404 });
    return NextResponse.json({ info }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Token details are unavailable right now." }, { status: 502 });
  }
}

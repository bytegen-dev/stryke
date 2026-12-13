import { NextResponse } from "next/server";
import { hashSecret } from "@/lib/hash.ts";
import { moversPath, parseMovers, SORTS, TIERS, type Mover, type Sort, type Tier } from "@/lib/movers/movers.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { withoutDangerous } from "@/lib/safety/check.ts";
import { callerIp } from "@/lib/server/auth.ts";

const NO_STORE = { "cache-control": "no-store" };
/** One answer serves everyone for this long, so the key's credits do not grow with the number of people looking. */
const KEEP_MS = 60_000;
const cache = new Map<string, { at: number; rows: Mover[] }>();

/** GET /api/movers?tier=low|mid|high&sort=hot|new -> { rows, at }. Needs a paid CoinGecko key (COINGECKO_API_KEY with COINGECKO_API_PLAN=pro). */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const tier = (Object.hasOwn(TIERS, params.get("tier") ?? "") ? params.get("tier") : "low") as Tier;
  const sort = (Object.hasOwn(SORTS, params.get("sort") ?? "") ? params.get("sort") : "hot") as Sort;
  const limit = await hitRateLimit(`movers:${hashSecret(callerIp(request)).slice(0, 16)}`, 30, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: { ...NO_STORE, "retry-after": String(limit.resetSeconds) } });
  const key = process.env.COINGECKO_API_KEY;
  if (!key || process.env.COINGECKO_API_PLAN !== "pro") return NextResponse.json({ error: "Movers isn't set up on this server yet." }, { status: 503, headers: NO_STORE });
  const id = `${tier}:${sort}`;
  const kept = cache.get(id);
  if (kept && Date.now() - kept.at < KEEP_MS) return NextResponse.json(kept, { headers: NO_STORE });
  try {
    const res = await fetch(`https://pro-api.coingecko.com/api/v3${moversPath(tier, sort)}`, { headers: { "x-cg-pro-api-key": key, accept: "application/json" }, cache: "no-store", signal: AbortSignal.timeout(10_000) });
    if (!res.ok) throw new Error(`CoinGecko answered ${res.status}`);
    // The upstream filter runs on figures a little older than the ones it returns, so the floor is checked again here.
    const liquid = parseMovers(await res.json()).filter((m) => m.liquidityUsd >= TIERS[tier].liquidity);
    // Coins that can be frozen or taken are not listed at all.
    const answer = { at: Date.now(), rows: await withoutDangerous("solana", liquid) };
    cache.set(id, answer);
    return NextResponse.json(answer, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "The coins are unavailable right now. Try again in a moment." }, { status: 502, headers: NO_STORE });
  }
}

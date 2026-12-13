import { NextResponse } from "next/server";
import { chainOf, isChainId } from "@/lib/chain/chains.ts";
import { hashSecret } from "@/lib/hash.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { checkTokens, checkWithSale } from "@/lib/safety/check.ts";
import { callerIp } from "@/lib/server/auth.ts";
import { isMint } from "@/lib/tokens/search.ts";

/**
 * Whether tokens can be frozen, taken or not sold back. Solana unless `chain` names another.
 *
 *   GET /api/tokens/safety?mints=<mint>,<mint>[&chain=base]   ->   { tokens: { [mint]: { level, reasons } } }
 *
 * With `sell=1` and one Solana coin, a holder's sale is tried too (`sellTest`: "sold" or "failed").
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const chain = params.get("chain") ?? "solana";
  if (!isChainId(chain)) return NextResponse.json({ error: "That chain isn't supported." }, { status: 400 });
  const valid = chain === "solana" ? isMint : chainOf(chain).isAddress;
  const mints = [...new Set((params.get("mints") ?? "").split(",").map((m) => m.trim()).filter(valid))].slice(0, 30);
  if (!mints.length) return NextResponse.json({ error: "Send at least one token address." }, { status: 400 });
  const limit = await hitRateLimit(`token-safety:${hashSecret(callerIp(request)).slice(0, 16)}`, 60, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: { "retry-after": String(limit.resetSeconds) } });
  const sell = chain === "solana" && mints.length === 1 && params.get("sell") === "1";
  const tokens = sell ? { [mints[0]]: await checkWithSale(mints[0]) } : await checkTokens(chain, mints);
  return NextResponse.json({ tokens }, { headers: { "cache-control": "no-store" } });
}

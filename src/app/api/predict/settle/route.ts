import { NextResponse } from "next/server";
import { isSolanaAddress } from "@/lib/base58.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { settlePredictFor } from "@/lib/server/predictSettle.ts";

const NO_STORE = { "cache-control": "no-store" };

/**
 * Pays out a wallet's demo predictions on questions Polymarket has resolved. The page asks when it sees one; the result comes from Polymarket, so the page cannot choose it.
 *
 *   POST /api/predict/settle   { trader }   ->   { settled, failed }
 */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  const body = (await request.json().catch(() => null)) as { trader?: unknown } | null;
  const trader = body?.trader;
  if (typeof trader !== "string" || !isSolanaAddress(trader)) return NextResponse.json({ error: "Connect the wallet you trade with." }, { status: 400, headers: NO_STORE });
  const limit = await hitRateLimit(`predict-settle:${account.id}`, 6, 60);
  const wallet = await hitRateLimit(`predict-settle-wallet:${trader}`, 6, 60);
  if (!limit.ok || !wallet.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: NO_STORE });
  try {
    return NextResponse.json(await settlePredictFor(trader), { headers: NO_STORE });
  } catch (e) {
    console.error("predict settle failed:", e instanceof Error ? e.message : "unknown error");
    return NextResponse.json({ settled: 0, failed: 1 }, { headers: NO_STORE });
  }
}

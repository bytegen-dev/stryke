import { NextResponse } from "next/server";
import { isSolanaAddress } from "@/lib/base58.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { settleDemoPerpsFor } from "@/lib/server/demoKeeper.ts";

const NO_STORE = { "cache-control": "no-store" };

/**
 * Settles what is due on a wallet's demo perps account now: a liquidation, a stop, a take profit, or funding that has not been counted for an hour. The scheduler does this for
 * every account once a minute; this is for the page that is open on the account, so a position past its liquidation price does not wait for the scheduler. Nothing is sent when
 * nothing is due, and the prices are the server's own, so the page cannot choose them.
 *
 *   POST /api/paper/settle   { trader }   ->   { settles, failed }
 *
 * 400 not a wallet, 401 not signed in, 429 too many.
 */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  const body = (await request.json().catch(() => null)) as { trader?: unknown } | null;
  const trader = body?.trader;
  if (typeof trader !== "string" || !isSolanaAddress(trader)) return NextResponse.json({ error: "Connect the wallet you trade with." }, { status: 400, headers: NO_STORE });
  const limit = await hitRateLimit(`paper-settle:${account.id}`, 12, 60);
  const wallet = await hitRateLimit(`paper-settle-wallet:${trader}`, 12, 60);
  if (!limit.ok || !wallet.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: NO_STORE });
  try {
    return NextResponse.json(await settleDemoPerpsFor(trader), { headers: NO_STORE });
  } catch (e) {
    console.error("demo settle failed:", e instanceof Error ? e.message : "unknown error");
    return NextResponse.json({ settles: 0, failed: 1 }, { headers: NO_STORE });
  }
}

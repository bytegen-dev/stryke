import { NextResponse } from "next/server";
import { isSolanaAddress } from "@/lib/base58.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { faucet } from "@/lib/server/predict.ts";

const NO_STORE = { "cache-control": "no-store" };

/**
 * Gives a wallet 1,000 test pUSD to trade the prediction markets with. A wallet that already holds 5,000 or more is told it has enough.
 *
 *   POST /api/predict/faucet   { wallet }   ->   { dollars }
 *
 * 400 not a wallet, 401 not signed in, 409 holds enough, 429 too many, 503 not available.
 */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  const body = (await request.json().catch(() => null)) as { wallet?: unknown } | null;
  const wallet = body?.wallet;
  if (typeof wallet !== "string" || !isSolanaAddress(wallet)) return NextResponse.json({ error: "Connect the wallet you trade with." }, { status: 400, headers: NO_STORE });
  const byAccount = await hitRateLimit(`predict-faucet:${account.id}`, 6, 3600);
  const byWallet = await hitRateLimit(`predict-faucet-wallet:${wallet}`, 6, 3600);
  if (!byAccount.ok || !byWallet.ok) return NextResponse.json({ error: "Too many requests. Try again later." }, { status: 429, headers: NO_STORE });
  const out = await faucet(wallet);
  if (out.ok) return NextResponse.json({ dollars: out.dollars }, { headers: NO_STORE });
  if (out.reason === "enough") return NextResponse.json({ error: "You already hold plenty of pUSD." }, { status: 409, headers: NO_STORE });
  return NextResponse.json({ error: "Test pUSD isn't available right now." }, { status: 503, headers: NO_STORE });
}

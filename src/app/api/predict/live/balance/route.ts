import { NextResponse } from "next/server";
import { isAddress } from "@solana/kit";
import { solanaRpc } from "@/lib/chain/solanaRpc.ts";
import { USDC_MINT } from "@/lib/predict/live.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { maxOrderUsd } from "@/lib/server/jupiterOrder.ts";

const NO_STORE = { "cache-control": "no-store" };

/** The USDC a wallet holds on Solana, and the most one order may spend. GET /api/predict/live/balance?wallet=...  ->  { usdc, maxOrderUsd }.  401 not signed in, 502 can't be read. */
export async function GET(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  const wallet = new URL(request.url).searchParams.get("wallet");
  if (!wallet || !isAddress(wallet)) return NextResponse.json({ error: "Connect the wallet you trade with." }, { status: 400, headers: NO_STORE });
  const limit = await hitRateLimit(`predict-live-balance:${account.id}`, 60, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: NO_STORE });
  const tokens = await solanaRpc<{ value: { account: { data: { parsed: { info: { tokenAmount: { uiAmount: number | null } } } } } }[] }>("mainnet", "getTokenAccountsByOwner", [wallet, { mint: USDC_MINT }, { encoding: "jsonParsed" }]);
  if (!tokens) return NextResponse.json({ error: "Your balance can't be read right now." }, { status: 502, headers: NO_STORE });
  const usdc = tokens.value.reduce((s, t) => s + (t.account.data.parsed.info.tokenAmount.uiAmount ?? 0), 0);
  return NextResponse.json({ usdc, maxOrderUsd: maxOrderUsd() }, { headers: NO_STORE });
}

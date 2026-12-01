import { NextResponse } from "next/server";
import { isAddressFor } from "@/lib/chain/chains.ts";
import { GhostError, ghostEnabled, prepareSponsored } from "@/lib/ghost/relayer.ts";
import { accountFor } from "@/lib/server/auth.ts";

const NO_STORE = { "cache-control": "no-store" };

/**
 * Builds a token transfer whose network fee is covered, for the wallet to sign. `POST { "from", "to", "mint", "amount" }` with the amount in the token's smallest units, as digits.
 * Returns `{ "transaction": "<base64, unsigned>" }`. 401 not signed in, 400 a bad request or one that cannot be covered, 429 too many just now, 503 not available.
 */
export async function POST(request: Request) {
  if (!(await accountFor(request))) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  if (!ghostEnabled()) return NextResponse.json({ error: "Fees can't be covered right now." }, { status: 503, headers: NO_STORE });
  const b = (await request.json().catch(() => null)) as { from?: unknown; to?: unknown; mint?: unknown; amount?: unknown } | null;
  const ok = (v: unknown): v is string => typeof v === "string" && isAddressFor("solana", v);
  if (!ok(b?.from) || !ok(b?.to) || !ok(b?.mint) || typeof b?.amount !== "string" || !/^[1-9]\d{0,19}$/.test(b.amount)) {
    return NextResponse.json({ error: "Send the wallet, the recipient, the token and the amount." }, { status: 400, headers: NO_STORE });
  }
  try {
    return NextResponse.json(await prepareSponsored({ from: b.from, to: b.to, mint: b.mint, amount: b.amount }), { headers: NO_STORE });
  } catch (e) {
    if (e instanceof GhostError) return NextResponse.json({ error: e.message }, { status: e.status, headers: NO_STORE });
    return NextResponse.json({ error: "The fee couldn't be covered for this transfer." }, { status: 502, headers: NO_STORE });
  }
}

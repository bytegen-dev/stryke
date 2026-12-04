import { NextResponse } from "next/server";
import { isAddressFor } from "@/lib/chain/chains.ts";
import { getAuthSecret } from "@/lib/auth/secret.ts";
import { GhostError, ghostEnabled, prepareSponsored } from "@/lib/ghost/relayer.ts";
import { issueTicket } from "@/lib/ghost/ticket.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor, siteDomain } from "@/lib/server/auth.ts";
import { getStores } from "@/lib/server/stores.ts";
import { proveWallet } from "@/lib/watch/proof.ts";

const NO_STORE = { "cache-control": "no-store" };

/**
 * Builds a token transfer whose network fee is covered, for the wallet to sign. Only for the Stryke wallet (the wallet of an email or Google login), and only after that wallet has
 * signed a message asking for it: `POST /api/auth/challenge` with purpose "sponsor" gives the message.
 *
 *   POST { "message", "signature", "to", "mint", "amount" }   the amount in the token's smallest units, as digits
 *
 * Returns `{ "transaction": "<base64, unsigned>", "ticket" }`; sending it needs the ticket. 401 not signed in or a signature that does not match, 400 a bad request or one that cannot
 * be covered, 403 not the Stryke wallet, 429 too many just now, 503 not available.
 */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const secret = getAuthSecret();
  if (!ghostEnabled() || !secret) return NextResponse.json({ error: "Fees can't be covered right now." }, { status: 503, headers: NO_STORE });
  const b = (await request.json().catch(() => null)) as { message?: unknown; signature?: unknown; to?: unknown; mint?: unknown; amount?: unknown } | null;
  const ok = (v: unknown): v is string => typeof v === "string" && isAddressFor("solana", v);
  if (!ok(b?.to) || !ok(b?.mint) || typeof b?.amount !== "string" || !/^[1-9]\d{0,19}$/.test(b.amount)) {
    return NextResponse.json({ error: "Send the recipient, the token and the amount." }, { status: 400, headers: NO_STORE });
  }
  const { accounts } = getStores();
  const now = Math.floor(Date.now() / 1000);
  const proof = await proveWallet(b, { accounts, secret, domain: siteDomain(request), now }, "sponsor");
  if (!proof.ok) return NextResponse.json({ error: proof.error }, { status: proof.status, headers: NO_STORE });
  // The covered fee is for the Stryke wallet: the signed-in account's own wallet, where the account signed in with a login and not with a wallet extension.
  const login = await accounts.loginOf(account.id);
  if (proof.wallet !== account.wallet || !login || login === "wallet") {
    return NextResponse.json({ error: "Only the Stryke wallet can have its fee covered." }, { status: 403, headers: NO_STORE });
  }
  const limit = await hitRateLimit(`ghost-prepare:${account.id}`, 10, 3600);
  if (!limit.ok) return NextResponse.json({ error: "Too many covered transfers just now. Try again in a little while." }, { status: 429, headers: { ...NO_STORE, "retry-after": String(limit.resetSeconds) } });
  try {
    const { transaction } = await prepareSponsored({ from: proof.wallet, to: b.to, mint: b.mint, amount: b.amount });
    const ticket = issueTicket(secret, account.id, transaction, now);
    if (!ticket) return NextResponse.json({ error: "The fee couldn't be covered for this transfer." }, { status: 502, headers: NO_STORE });
    return NextResponse.json({ transaction, ticket }, { headers: NO_STORE });
  } catch (e) {
    if (e instanceof GhostError) return NextResponse.json({ error: e.message }, { status: e.status, headers: NO_STORE });
    return NextResponse.json({ error: "The fee couldn't be covered for this transfer." }, { status: 502, headers: NO_STORE });
  }
}

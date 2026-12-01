import { NextResponse } from "next/server";
import { checkChallenge } from "@/lib/auth/challenge.ts";
import { getAuthSecret } from "@/lib/auth/secret.ts";
import { createSession } from "@/lib/auth/session.ts";
import { verifyWalletSignature } from "@/lib/auth/verify.ts";
import { hashSecret } from "@/lib/hash.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { callerIp, sessionCookie, siteDomain } from "@/lib/server/auth.ts";
import { getStores } from "@/lib/server/stores.ts";

/**
 * Finishes a sign-in.
 *
 *   POST { "message": "<the text that was signed>", "signature": "<the wallet's signature, base64>" }
 *   ->   { "account": { "id", "wallet", "plan" } }, and a session cookie
 *
 * The message must be one this server issued for this site, not expired and not used before, and the signature must be the wallet's own. The wallet's account is
 * made the first time. 400 a bad or used message, 401 a signature that does not match the wallet, 429 too many tries, 503 sign-in is not set up.
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { message?: unknown; signature?: unknown } | null;
  if (typeof body?.message !== "string" || typeof body?.signature !== "string") return NextResponse.json({ error: "Send the message and the signature." }, { status: 400 });
  const secret = getAuthSecret();
  if (!secret) return NextResponse.json({ error: "Sign-in isn't set up yet." }, { status: 503 });
  const limit = await hitRateLimit(`auth-verify:${hashSecret(callerIp(request)).slice(0, 16)}`, 30, 600);
  if (!limit.ok) return NextResponse.json({ error: "Too many sign-in tries. Try again in a few minutes." }, { status: 429, headers: { "retry-after": String(limit.resetSeconds) } });

  const now = Math.floor(Date.now() / 1000);
  const checked = checkChallenge(body.message, { domain: siteDomain(request), secret, now });
  if (!checked.ok) {
    const why = checked.reason === "expired" ? "That sign-in took too long. Try again." : "That sign-in message isn't valid. Try again.";
    return NextResponse.json({ error: why }, { status: 400 });
  }
  if (!verifyWalletSignature(checked.address, body.message, body.signature)) return NextResponse.json({ error: "That signature doesn't match the wallet." }, { status: 401 });

  const { accounts } = getStores();
  // Only now is the nonce used up, so a signature that did not pass cannot burn someone else's message.
  if (!(await accounts.consumeNonce(checked.nonce, checked.expiresAt))) return NextResponse.json({ error: "That sign-in was already used. Try again." }, { status: 400 });
  const account = await accounts.upsertByWallet(checked.address);
  const { token } = createSession(account.id, secret, now);
  return NextResponse.json({ account: { id: account.id, wallet: account.wallet, plan: account.plan } }, { headers: { "set-cookie": sessionCookie(token), "cache-control": "no-store" } });
}

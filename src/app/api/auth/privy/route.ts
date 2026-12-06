import { NextResponse, after } from "next/server";
import { completePrivyLogin } from "@/lib/auth/privyLogin.ts";
import { getAuthSecret } from "@/lib/auth/secret.ts";
import { createSession } from "@/lib/auth/session.ts";
import { hashSecret } from "@/lib/hash.ts";
import { privyConfigured, privyTokenOf, verifyPrivyToken } from "@/lib/privy/server.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { callerIp, sessionCookie, siteDomain } from "@/lib/server/auth.ts";
import { getStores } from "@/lib/server/stores.ts";
import { syncWebhookNow } from "@/lib/server/webhook.ts";
import { watchStrykeWallet } from "@/lib/watch/own.ts";

/**
 * Finishes a sign-in made with Privy (email or Google), after the browser has the login's embedded Solana wallet.
 *
 *   POST  with  Authorization: Bearer <the Privy access token>
 *         { "message": "<challenge from /api/auth/challenge for the embedded wallet>", "signature": "<the wallet's signature, base64>", "provider"?: "email" | "google" | "twitter" | "passkey" }
 *   ->    { "account": { "id", "wallet", "plan" } }, and a session cookie
 *
 * Two proofs are needed (see lib/auth/privyLogin.ts). 400 a bad or used message, 401 a token or signature that does not check out, 409 a wallet that already belongs to
 * another login, 429 too many tries, 501 Privy login is not set up here, 503 sign-in is not set up.
 */
export async function POST(request: Request) {
  if (!privyConfigured()) return NextResponse.json({ error: "Email and Google sign-in aren't set up here." }, { status: 501 });
  const secret = getAuthSecret();
  if (!secret) return NextResponse.json({ error: "Sign-in isn't set up yet." }, { status: 503 });
  const limit = await hitRateLimit(`auth-privy:${hashSecret(callerIp(request)).slice(0, 16)}`, 30, 600);
  if (!limit.ok) return NextResponse.json({ error: "Too many sign-in tries. Try again in a few minutes." }, { status: 429, headers: { "retry-after": String(limit.resetSeconds) } });
  const body = (await request.json().catch(() => null)) as { message?: unknown; signature?: unknown; provider?: unknown } | null;
  const now = Math.floor(Date.now() / 1000);
  const result = await completePrivyLogin({ token: privyTokenOf(request), message: body?.message, signature: body?.signature, provider: body?.provider }, { verifyToken: (t) => verifyPrivyToken(t), accounts: getStores().accounts, secret, domain: siteDomain(request), now });
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });
  // The first time this login signs in, its Stryke wallet is watched, so the Overview has something to show.
  if (result.created && (await watchStrykeWallet(getStores().watches, result.account.id, result.account.wallet))) after(syncWebhookNow);
  const { token } = createSession(result.account.id, secret, now);
  return NextResponse.json({ account: { id: result.account.id, wallet: result.account.wallet, plan: result.account.plan } }, { headers: { "set-cookie": sessionCookie(token), "cache-control": "no-store" } });
}

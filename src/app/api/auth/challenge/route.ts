import { NextResponse } from "next/server";
import { createChallenge } from "@/lib/auth/challenge.ts";
import { getAuthSecret } from "@/lib/auth/secret.ts";
import { isSolanaAddress } from "@/lib/base58.ts";
import { hashSecret } from "@/lib/hash.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor, callerIp, siteDomain } from "@/lib/server/auth.ts";

/**
 * Starts a sign-in.
 *
 *   POST { "address": "<Solana wallet address>", "purpose"?: "watch" | "claim" | "sponsor" }   ->   { "message": "<text for the wallet to sign>" }
 *
 * An EVM address (0x…) is accepted for "watch" only: an EVM wallet can be proven and watched, but signing in and the other purposes stay with Solana wallets.
 *
 * With purpose "watch" the message is for proving a wallet to watch, with "claim" for asking for test SOL, and with "sponsor" for asking for a transfer's network fee to be covered; neither is for signing in, and only a signed-in account may ask for one.
 *
 * The message expires in five minutes and works once. 400 a bad address, 429 too many tries, 503 sign-in is not set up (no AUTH_SECRET in production).
 */
export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { address?: unknown; purpose?: unknown } | null;
  const address = typeof body?.address === "string" ? body.address.trim() : "";
  const purpose = body?.purpose === "watch" ? "watch" : body?.purpose === "claim" ? "claim" : body?.purpose === "sponsor" ? "sponsor" : "signin";
  const evm = /^0x[0-9a-fA-F]{40}$/.test(address);
  if (!isSolanaAddress(address) && !(evm && purpose === "watch")) return NextResponse.json({ error: "That doesn't look like a Solana wallet address." }, { status: 400 });
  if (purpose !== "signin" && !(await accountFor(request))) return NextResponse.json({ error: "Connect first." }, { status: 401 });
  const secret = getAuthSecret();
  if (!secret) return NextResponse.json({ error: "Sign-in isn't set up yet." }, { status: 503 });
  const limit = await hitRateLimit(`auth-challenge:${hashSecret(callerIp(request)).slice(0, 16)}`, 30, 600);
  if (!limit.ok) return NextResponse.json({ error: "Too many sign-in tries. Try again in a few minutes." }, { status: 429, headers: { "retry-after": String(limit.resetSeconds) } });
  const { message } = createChallenge({ address, domain: siteDomain(request), secret, now: Math.floor(Date.now() / 1000), purpose });
  return NextResponse.json({ message }, { headers: { "cache-control": "no-store" } });
}

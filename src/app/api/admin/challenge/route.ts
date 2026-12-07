import { NextResponse } from "next/server";
import { createChallenge } from "@/lib/auth/challenge.ts";
import { getAuthSecret } from "@/lib/auth/secret.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { adminWallet, passwordDone } from "@/lib/server/adminAuth.ts";
import { callerIp, siteDomain } from "@/lib/server/auth.ts";

const NO_STORE = { "cache-control": "no-store" };

/** The message the admin wallet signs, after the password: `POST { "address": "<wallet>" }` -> `{ "message": "..." }`. Only the admin wallet is given one, and only after the password. */
export async function POST(request: Request) {
  if (!passwordDone(request)) return NextResponse.json({ error: "Enter the password first." }, { status: 401, headers: NO_STORE });
  const secret = getAuthSecret();
  if (!secret) return NextResponse.json({ error: "Sign-in isn't set up yet." }, { status: 503, headers: NO_STORE });
  const limit = await hitRateLimit(`admin-challenge:${callerIp(request)}`, 15, 900);
  if (!limit.ok) return NextResponse.json({ error: "Too many tries. Wait a few minutes and try again." }, { status: 429, headers: { ...NO_STORE, "retry-after": String(limit.resetSeconds) } });
  const body = (await request.json().catch(() => null)) as { address?: unknown } | null;
  const address = typeof body?.address === "string" ? body.address.trim() : "";
  if (!address || address !== adminWallet()) return NextResponse.json({ error: "That isn't the admin wallet." }, { status: 403, headers: NO_STORE });
  const { message } = createChallenge({ address, domain: siteDomain(request), secret, now: Math.floor(Date.now() / 1000), purpose: "admin" });
  return NextResponse.json({ message }, { headers: NO_STORE });
}

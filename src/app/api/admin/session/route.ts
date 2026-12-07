import { NextResponse } from "next/server";
import { checkChallenge } from "@/lib/auth/challenge.ts";
import { getAuthSecret } from "@/lib/auth/secret.ts";
import { verifyWalletSignature } from "@/lib/auth/verify.ts";
import { ADMIN_COOKIE, ADMIN_MAX_AGE, ADMIN_PENDING_COOKIE, PENDING_MAX_AGE, adminConfigured, adminToken, adminWallet, checkAdminPassword, isAdmin, passwordDone, passwordToken } from "@/lib/server/adminAuth.ts";
import { turnstileConfigured, verifyTurnstile } from "@/lib/server/turnstile.ts";
import { getStores } from "@/lib/server/stores.ts";
import { callerIp, siteDomain } from "@/lib/server/auth.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";

const NO_STORE = { "cache-control": "no-store" };
const secure = (request: Request) => new URL(request.url).protocol === "https:" || process.env.NODE_ENV === "production";
const cookie = { httpOnly: true, sameSite: "strict" as const, path: "/" };

/** Whether the admin page is set up, and how far this browser has got: `step` is "password", then "wallet", then "done". */
export async function GET(request: Request) {
  const signedIn = isAdmin(request);
  return NextResponse.json({ configured: adminConfigured(), signedIn, step: signedIn ? "done" : passwordDone(request) ? "wallet" : "password" }, { headers: NO_STORE });
}

/**
 * Signs in in two steps. `{ password }` is the first: it only earns a short "password done" cookie. `{ message, signature }` is the second: the message comes from
 * /api/admin/challenge, and the admin wallet's signature of it earns the sign-in cookie. Few tries from one address and few overall.
 */
export async function POST(request: Request) {
  if (!adminConfigured()) return NextResponse.json({ error: "The admin page is not set up. Set ADMIN_PASSWORD (12 or more characters) and ADMIN_WALLET (a Solana address)." }, { status: 404, headers: NO_STORE });
  const body = (await request.json().catch(() => null)) as { password?: unknown; turnstile?: unknown; message?: unknown; signature?: unknown } | null;

  // Step two: the admin wallet's signature, after the password.
  if (typeof body?.message === "string" || typeof body?.signature === "string") {
    if (!passwordDone(request)) return NextResponse.json({ error: "Enter the password first." }, { status: 401, headers: NO_STORE });
    const wallet = await hitRateLimit(`admin-wallet:${callerIp(request)}`, 10, 900);
    if (!wallet.ok) return NextResponse.json({ error: "Too many tries. Wait a few minutes and try again." }, { status: 429, headers: { ...NO_STORE, "retry-after": String(wallet.resetSeconds) } });
    const secret = getAuthSecret();
    if (!secret || typeof body.message !== "string" || typeof body.signature !== "string") return NextResponse.json({ error: "Send the message and the signature." }, { status: 400, headers: NO_STORE });
    const checked = checkChallenge(body.message, { domain: siteDomain(request), secret, now: Math.floor(Date.now() / 1000), purpose: "admin" });
    if (!checked.ok) return NextResponse.json({ error: checked.reason === "expired" ? "That took too long. Try again." : "That message isn't valid. Try again." }, { status: 400, headers: NO_STORE });
    if (checked.address !== adminWallet() || !verifyWalletSignature(checked.address, body.message, body.signature)) return NextResponse.json({ error: "That isn't the admin wallet's signature." }, { status: 401, headers: NO_STORE });
    if (!(await getStores().accounts.consumeNonce(checked.nonce, checked.expiresAt))) return NextResponse.json({ error: "That message was already used. Try again." }, { status: 400, headers: NO_STORE });
    const res = NextResponse.json({ signedIn: true }, { headers: NO_STORE });
    res.cookies.set(ADMIN_COOKIE, adminToken(), { ...cookie, secure: secure(request), maxAge: ADMIN_MAX_AGE });
    res.cookies.set(ADMIN_PENDING_COOKIE, "", { ...cookie, secure: secure(request), maxAge: 0 });
    return res;
  }

  // Step one: the password. Three tries an hour from one address, and thirty overall, and the Cloudflare check has to pass before the password is even looked at.
  if (!turnstileConfigured()) {
    if (process.env.NODE_ENV === "production") return NextResponse.json({ error: "The admin page is not set up. Set TURNSTILE_SECRET_KEY and NEXT_PUBLIC_TURNSTILE_SITE_KEY." }, { status: 503, headers: NO_STORE });
  }
  const [mine, all] = await Promise.all([hitRateLimit(`admin:${callerIp(request)}`, 3, 3600), hitRateLimit("admin:all", 30, 3600)]);
  if (!mine.ok || !all.ok) {
    const wait = Math.max(mine.ok ? 0 : mine.resetSeconds, all.ok ? 0 : all.resetSeconds);
    return NextResponse.json({ error: `Too many tries. Wait ${Math.ceil(wait / 60)} min and try again.` }, { status: 429, headers: { ...NO_STORE, "retry-after": String(wait) } });
  }
  if (turnstileConfigured() && !(await verifyTurnstile((body as { turnstile?: unknown } | null)?.turnstile, callerIp(request)))) return NextResponse.json({ error: "The check didn't pass. Tick the box and try again." }, { status: 400, headers: NO_STORE });
  if (!checkAdminPassword(body?.password)) return NextResponse.json({ error: "That password isn't right." }, { status: 401, headers: NO_STORE });
  const res = NextResponse.json({ step: "wallet" }, { headers: NO_STORE });
  res.cookies.set(ADMIN_PENDING_COOKIE, passwordToken(), { ...cookie, secure: secure(request), maxAge: PENDING_MAX_AGE });
  return res;
}

export async function DELETE(request: Request) {
  const res = NextResponse.json({ signedIn: false }, { headers: NO_STORE });
  res.cookies.set(ADMIN_COOKIE, "", { ...cookie, secure: secure(request), maxAge: 0 });
  res.cookies.set(ADMIN_PENDING_COOKIE, "", { ...cookie, secure: secure(request), maxAge: 0 });
  return res;
}

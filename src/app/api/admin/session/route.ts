import { NextResponse } from "next/server";
import { ADMIN_COOKIE, ADMIN_MAX_AGE, adminConfigured, adminToken, checkAdminPassword, isAdmin } from "@/lib/server/adminAuth.ts";
import { callerIp } from "@/lib/server/auth.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";

const NO_STORE = { "cache-control": "no-store" };
const secure = (request: Request) => new URL(request.url).protocol === "https:" || process.env.NODE_ENV === "production";
const cookie = { httpOnly: true, sameSite: "strict" as const, path: "/" };

/** Whether the admin page is set up, and whether this browser is signed in. */
export async function GET(request: Request) {
  return NextResponse.json({ configured: adminConfigured(), signedIn: isAdmin(request) }, { headers: NO_STORE });
}

/** Signs in with the admin password. Few tries from one address and few overall. */
export async function POST(request: Request) {
  if (!adminConfigured()) return NextResponse.json({ error: "The admin page is not set up. Set ADMIN_PASSWORD (12 or more characters)." }, { status: 404, headers: NO_STORE });
  const [mine, all] = await Promise.all([hitRateLimit(`admin:${callerIp(request)}`, 5, 900), hitRateLimit("admin:all", 30, 3600)]);
  if (!mine.ok || !all.ok) {
    const wait = Math.max(mine.ok ? 0 : mine.resetSeconds, all.ok ? 0 : all.resetSeconds);
    return NextResponse.json({ error: `Too many tries. Wait ${Math.ceil(wait / 60)} min and try again.` }, { status: 429, headers: { ...NO_STORE, "retry-after": String(wait) } });
  }
  const body = (await request.json().catch(() => null)) as { password?: unknown } | null;
  if (!checkAdminPassword(body?.password)) return NextResponse.json({ error: "That password isn't right." }, { status: 401, headers: NO_STORE });
  const res = NextResponse.json({ signedIn: true }, { headers: NO_STORE });
  res.cookies.set(ADMIN_COOKIE, adminToken(), { ...cookie, secure: secure(request), maxAge: ADMIN_MAX_AGE });
  return res;
}

export async function DELETE(request: Request) {
  const res = NextResponse.json({ signedIn: false }, { headers: NO_STORE });
  res.cookies.set(ADMIN_COOKIE, "", { ...cookie, secure: secure(request), maxAge: 0 });
  return res;
}

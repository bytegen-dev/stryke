import { NextResponse } from "next/server";
import { sessionCookie } from "@/lib/server/auth.ts";

/** Signs out: the session cookie is cleared. (A session cookie cannot be cut short on the server; clearing it signs this browser out.) */
export async function POST() {
  return NextResponse.json({ ok: true }, { headers: { "set-cookie": sessionCookie(null), "cache-control": "no-store" } });
}

import { NextResponse } from "next/server";
import { accountFor } from "@/lib/server/auth.ts";
import { liveEvents } from "@/lib/server/jupiterPredict.ts";

const NO_STORE = { "cache-control": "no-store" };

/**
 * The live prediction events on Jupiter (Polymarket and others) with their markets and prices now.
 *
 *   GET /api/predict/live   ->   { events }
 *
 * 401 not signed in, 503 when Jupiter cannot be read.
 */
export async function GET(request: Request) {
  if (!(await accountFor(request))) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  const events = await liveEvents();
  if (!events) return NextResponse.json({ error: "Live prices aren't available right now." }, { status: 503, headers: NO_STORE });
  return NextResponse.json({ events }, { headers: NO_STORE });
}

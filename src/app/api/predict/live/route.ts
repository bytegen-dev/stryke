import { NextResponse } from "next/server";
import { accountFor } from "@/lib/server/auth.ts";
import type { LiveMarket } from "@/lib/predict/live.ts";
import { liveEvents } from "@/lib/server/jupiterPredict.ts";

const NO_STORE = { "cache-control": "no-store" };

/**
 * The live prediction events on Jupiter (Polymarket and others) with their markets and prices now.
 *
 *   GET /api/predict/live               ->   { events }, each with its likeliest options
 *   GET /api/predict/live?event=<id>    ->   { markets }, every option of one event
 *
 * 401 not signed in, 503 when Jupiter cannot be read.
 */
export async function GET(request: Request) {
  if (!(await accountFor(request))) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  const events = await liveEvents();
  if (!events) return NextResponse.json({ error: "Live prices aren't available right now." }, { status: 503, headers: NO_STORE });
  const likeliest = (markets: LiveMarket[]) => [...markets].sort((a, b) => b.yes - a.yes);
  const id = new URL(request.url).searchParams.get("event");
  if (id) return NextResponse.json({ markets: likeliest(events.find((e) => e.id === id)?.all ?? []) }, { headers: NO_STORE });
  return NextResponse.json({ events: events.map(({ all, ...e }) => ({ ...e, markets: likeliest(all ?? e.markets).slice(0, e.markets.length) })) }, { headers: NO_STORE });
}

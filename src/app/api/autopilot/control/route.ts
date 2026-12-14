import { NextResponse } from "next/server";
import { pause, resume } from "@/lib/autopilot/engine.ts";
import { viewRun } from "@/lib/autopilot/view.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { killRun, readMarkets, withRun } from "@/lib/server/autopilotRun.ts";
import { getStores } from "@/lib/server/stores.ts";

const NO_STORE = { "cache-control": "no-store" };

/**
 * Controls the account's run: `POST { action: "pause" | "resume" | "stop" }`. Stop is the kill switch: it closes everything at the markets' prices now and ends the run for good.
 * 401 not signed in, 404 no live run, 503 when the markets cannot be read to close at (nothing is changed then).
 */
export const maxDuration = 60;

export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const limit = await hitRateLimit(`autopilot-control:${account.id}`, 20, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: NO_STORE });
  const body = (await request.json().catch(() => null)) as { action?: unknown } | null;
  const store = getStores().autopilot;
  const state = await store.get(account.id);
  if (!state || (state.status !== "running" && state.status !== "paused")) return NextResponse.json({ error: "There is no run going." }, { status: 404, headers: NO_STORE });
  const now = Math.floor(Date.now() / 1000);
  let next = state;
  if (body?.action === "pause" || body?.action === "resume") {
    const change = body.action === "pause" ? pause : resume;
    // On the run as stored once no step is working on it, so neither undoes the other.
    const changed = await withRun(account.id, 40_000, async () => {
      const fresh = await store.get(account.id);
      if (!fresh) return null;
      const made = change(fresh, now);
      await store.save(account.id, made);
      return made;
    });
    if (!changed) return NextResponse.json({ error: "The run is busy. Try again in a moment." }, { status: 503, headers: NO_STORE });
    next = changed;
  } else if (body?.action === "stop") {
    const killed = await killRun(account.id);
    if (!killed) return NextResponse.json({ error: "Nothing was closed: the run is busy or the markets can't be read. Try again in a moment." }, { status: 503, headers: NO_STORE });
    next = killed;
  } else return NextResponse.json({ error: 'action must be "pause", "resume" or "stop".' }, { status: 400, headers: NO_STORE });
  return NextResponse.json({ run: viewRun(next, (await readMarkets()) ?? new Map()) }, { headers: NO_STORE });
}

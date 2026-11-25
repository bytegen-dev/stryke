import { NextResponse } from "next/server";
import { runCheck } from "@/lib/server/runCheck.ts";
import { safeEqual } from "@/lib/server/safeEqual.ts";
import { getStores } from "@/lib/server/stores.ts";
import { getCheckDeps } from "@/lib/watch/live.ts";

export const maxDuration = 60;

/** A wallet is due when it was last checked this long ago (seconds), and at most this many are taken in one run. */
const DUE_AFTER_SECONDS = 50;
const MAX_PER_RUN = 25;
/** Stop starting new checks after this long, so the run ends before the platform's limit. */
const BUDGET_MS = 45_000;

/**
 * The scheduler: checks the watched wallets that are due, whether or not anyone has the page open, so price-driven rules (a stop, a trim level, a give-back) alert
 * even when the app is closed. Call it every minute or so.
 *
 *   GET or POST   with   Authorization: Bearer <CRON_SECRET>
 *
 * Vercel Cron sends that header itself when CRON_SECRET is set (cron jobs that run every minute need a plan that allows them; any other scheduler that can send the
 * header, such as cron-job.org, works too). 401 without the secret, 503 when CRON_SECRET or the chain reader is not set up. The endpoint is never open.
 */
async function run(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "The scheduler isn't set up." }, { status: 503 });
  if (!safeEqual(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  const deps = getCheckDeps(BUDGET_MS);
  if (!deps) return NextResponse.json({ error: "Wallet watching isn't set up yet." }, { status: 503 });

  const started = Date.now();
  const due = await getStores().watches.due(deps.now() - DUE_AFTER_SECONDS, MAX_PER_RUN);
  let checked = 0;
  let failed = 0;
  let alerts = 0;
  for (const watch of due) {
    if (Date.now() - started > BUDGET_MS) break;
    const r = await runCheck(watch, deps, { minGapSeconds: 0 });
    if (r.skipped) continue;
    if (r.error) failed++;
    else checked++;
    alerts += r.newAlerts.length;
  }
  return NextResponse.json({ due: due.length, checked, failed, alerts }, { headers: { "cache-control": "no-store" } });
}

export const GET = run;
export const POST = run;

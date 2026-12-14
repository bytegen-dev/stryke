import { NextResponse } from "next/server";
import { settleDemoPerps } from "@/lib/server/demoKeeper.ts";
import { runAutopilots } from "@/lib/server/autopilotRun.ts";
import { settleJournal } from "@/lib/server/journalRun.ts";
import { runDueChecks } from "@/lib/server/scheduler.ts";
import { safeEqual } from "@/lib/server/safeEqual.ts";
import { jobsOnWorker } from "@/lib/server/jobsOnWorker.ts";

export const maxDuration = 60;

/** Stop starting new checks after this long, so the run ends before the platform's limit, and before an outside scheduler on a free plan (cron-job.org waits about 30 seconds) gives up on the answer. */
const BUDGET_MS = 20_000;
/** Demo perps that are due (a stop, a take profit, liquidation, or funding) are settled after the wallets, within this. */
const PERPS_BUDGET_MS = 8_000;
/** The journal's scores that have come due are taken after that, within this. */
const JOURNAL_BUDGET_MS = 6_000;
/** Autopilot runs are stepped before that, within this. */
const AUTOPILOT_BUDGET_MS = 8_000;

/**
 * The scheduler: checks the watched wallets that are due, whether or not anyone has the page open, so price-driven rules (a stop, a trim level, a give-back) alert
 * even when the app is closed. Call it every minute or so.
 *
 *   GET or POST   with   Authorization: Bearer <CRON_SECRET>
 *
 * A server that stays running (a laptop, Railway) does this by itself with a timer (lib/server/scheduler.ts), so this endpoint is for hosts that do not, such as Vercel. Vercel Cron sends that header itself when CRON_SECRET is set (cron jobs that run every minute need a plan that allows them; any other scheduler that can send the
 * header, such as cron-job.org, works too). 401 without the secret, 503 when CRON_SECRET or the chain reader is not set up. Demo perps that are due are settled on the chain in the same run (lib/server/demoKeeper.ts). The endpoint is never open.
 */
async function run(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "The scheduler isn't set up." }, { status: 503 });
  if (!safeEqual(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  // A worker that stays running (Railway) does this with its own timer; set JOBS_ON_WORKER=1 here so a cron left on never does the same work twice.
  if (jobsOnWorker()) return NextResponse.json({ skipped: "The worker does this." }, { headers: { "cache-control": "no-store" } });
  const summary = await runDueChecks(BUDGET_MS);
  // The demo keeper needs no chain reader of the watcher's, so it runs whether or not wallet watching is set up. A failure there is noted and does not fail the run.
  const demoPerps = await settleDemoPerps(PERPS_BUDGET_MS).catch((e) => {
    console.error("demo keeper failed:", e instanceof Error ? e.message : "unknown error");
    return null;
  });
  // Each live Autopilot run is stepped. A failure is noted and does not fail the run.
  const autopilot = await runAutopilots(AUTOPILOT_BUDGET_MS).catch((e) => {
    console.error("autopilot failed:", e instanceof Error ? e.message : "unknown error");
    return null;
  });
  // The journal's scores that have come due, within a few seconds. A failure is noted and does not fail the run.
  const journal = await settleJournal(JOURNAL_BUDGET_MS).catch((e) => {
    console.error("journal failed:", e instanceof Error ? e.message : "unknown error");
    return null;
  });
  if (!summary) return NextResponse.json({ error: "Wallet watching isn't set up yet.", demoPerps, journal, autopilot }, { status: 503 });
  return NextResponse.json({ ...summary, demoPerps, journal, autopilot }, { headers: { "cache-control": "no-store" } });
}

export const GET = run;
export const POST = run;

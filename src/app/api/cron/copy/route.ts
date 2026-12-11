import { NextResponse } from "next/server";
import { runCopyPass } from "@/lib/server/copyWorker.ts";
import { safeEqual } from "@/lib/server/safeEqual.ts";
import { jobsOnWorker } from "@/lib/server/jobsOnWorker.ts";

export const maxDuration = 60;
/** How long one call keeps checking. Under 30 seconds, because outside schedulers such as cron-job.org give up on a request after 30. */
const BUDGET_MS = 25_000;
const EVERY_MS = 2_000;

/**
 * Follows the traders people copy. Where the server stays running this is done by a timer every couple of seconds (lib/server/scheduler.ts); on a host that sleeps
 * (Vercel) call this every minute from a scheduler (Vercel cron or cron-job.org): each call keeps checking every two seconds for about 25 seconds, so a trade is
 * seen within seconds, or at worst about 35 seconds late. A host that stays running has no such gap.
 *
 *   GET or POST   with   Authorization: Bearer <CRON_SECRET>
 */
async function run(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "The scheduler isn't set up." }, { status: 503 });
  if (!safeEqual(request.headers.get("authorization") ?? "", `Bearer ${secret}`)) return NextResponse.json({ error: "Not allowed." }, { status: 401 });
  // A worker that stays running (Railway) does this with its own timer; set JOBS_ON_WORKER=1 here so a cron left on never does the same work twice.
  if (jobsOnWorker()) return NextResponse.json({ skipped: "The worker does this." }, { headers: { "cache-control": "no-store" } });
  const started = Date.now();
  let handled = 0;
  let passes = 0;
  while (Date.now() - started < BUDGET_MS) {
    const t = Date.now();
    handled += await runCopyPass().catch((e) => {
      console.error("copy pass failed:", e instanceof Error ? e.message : "unknown error");
      return 0;
    });
    passes++;
    const wait = EVERY_MS - (Date.now() - t);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  }
  return NextResponse.json({ passes, handled }, { headers: { "cache-control": "no-store" } });
}

export const GET = run;
export const POST = run;

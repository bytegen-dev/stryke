/**
 * Runs copy trading on its own, for a small server that stays running, while the app itself stays on Vercel. It does only what the copy loop does: look at the
 * traders people follow and carry their trades out, the moment they happen. It uses the same database and keys as the app, so give it the same values for
 * DATABASE_URL, AGENT_KEY_SECRET (opens the trading keys for live copies), VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT (push notifications) and
 * NEXT_PUBLIC_SITE_URL:
 *
 *   node --env-file=.env --experimental-strip-types scripts/copy-worker.ts
 *
 * With this running, turn off the cron job that calls /api/cron/copy.
 */
import { startCopyLoop } from "../src/lib/server/copyLoop.ts";

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL isn't set: the worker would copy nothing that anyone asked for. Give it the app's environment.");
  process.exit(1);
}
startCopyLoop();
console.log("Copy worker running.");
// A timer keeps the process alive; this makes it explicit.
setInterval(() => {}, 60_000);

/**
 * The background work, for a small server that stays running (Railway) while the app itself stays on Vercel:
 *
 * - copy trading: the traders people follow are looked at every two seconds, and at once when Hyperliquid reports one of their fills;
 * - the wallet checks, every minute: price-driven rules (a stop, a trim level, a give-back) alert with the app closed;
 * - the demo perps keeper, every minute: stops, take-profits, liquidations and funding on the devnet program.
 *
 * It is the app's own scheduler (src/lib/server/scheduler.ts), run without Next. Give it the same values as the app for:
 *   DATABASE_URL, AGENT_KEY_SECRET, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, NEXT_PUBLIC_SITE_URL   (copy trading)
 *   HELIUS_API_KEY and/or ALCHEMY_API_KEY                                                                  (wallet checks)
 *   PAPER_RELAYER_SEED, PAPER_PRICE_SIGNER_SEED                                                            (demo keeper)
 * A job whose keys are missing is skipped and the rest still run.
 *
 *   node --env-file=.env --experimental-transform-types scripts/copy-worker.ts   (transform, not strip: the generated program client uses enums)
 *   Needs Node 22 to 25: Node 26 removed the flag. On Railway, RAILPACK_NODE_VERSION=22.
 *
 * With this running, turn off the cron jobs that call /api/cron/copy and /api/cron/check.
 */
import { register } from "node:module";

if (!process.env.DATABASE_URL) {
  console.error("DATABASE_URL isn't set: the worker would act on nothing anyone asked for. Give it the app's environment.");
  process.exit(1);
}
// The app's source imports some files without an extension and some through "@/"; teach Node both before loading it.
register("./resolve-ts.mjs", import.meta.url);
const { startScheduler } = await import("../src/lib/server/scheduler.ts");
startScheduler();
const missing = [!process.env.HELIUS_API_KEY && !process.env.ALCHEMY_API_KEY && "wallet checks (HELIUS_API_KEY or ALCHEMY_API_KEY)", !process.env.PAPER_RELAYER_SEED && "demo keeper (PAPER_RELAYER_SEED)"].filter(Boolean);
console.log(`Worker running: copy trading, wallet checks and the demo keeper.${missing.length ? ` Skipped for missing keys: ${missing.join(", ")}.` : ""}`);
// The timers keep the process alive; this makes it explicit.
setInterval(() => {}, 60_000);

import { startFillFeed } from "./fillFeed.ts";
import { runCopyPass } from "./copyWorker.ts";
import { settleDemoPerps } from "./demoKeeper.ts";
import { runCheck } from "./runCheck.ts";
import { getStores } from "./stores.ts";
import { getCheckDeps, sharedNow } from "../watch/live.ts";

/** A wallet is due when it was last checked this long ago (seconds), and at most this many are taken in one run. */
export const DUE_AFTER_SECONDS = 50;
export const MAX_PER_RUN = 25;

export interface RunSummary {
  due: number;
  checked: number;
  failed: number;
  alerts: number;
}

/**
 * Checks the watched wallets that are due, whether or not anyone has the page open, so a new trade and the price-driven rules (a stop, a trim level, a give-back) alert
 * with the app closed. Stops starting new checks after `budgetMs`. Returns null when no chain reader is set up at all (no HELIUS_API_KEY and no ALCHEMY_API_KEY); a
 * watch on a chain whose key is missing is simply left for that chain's key to arrive.
 */
export async function runDueChecks(budgetMs: number): Promise<RunSummary | null> {
  if (!process.env.HELIUS_API_KEY && !process.env.ALCHEMY_API_KEY) return null;
  const started = Date.now();
  const due = await getStores().watches.due(sharedNow() - DUE_AFTER_SECONDS, MAX_PER_RUN);
  const out: RunSummary = { due: due.length, checked: 0, failed: 0, alerts: 0 };
  for (const watch of due) {
    if (Date.now() - started > budgetMs) break;
    const deps = getCheckDeps(watch.chain, budgetMs);
    if (!deps) continue;
    const r = await runCheck(watch, deps, { minGapSeconds: 0 });
    if (r.skipped) continue;
    if (r.error) out.failed++;
    else out.checked++;
    out.alerts += r.newAlerts.length;
  }
  return out;
}

const EVERY_MS = 60_000;
const COPY_EVERY_MS = 2_000;

/**
 * The scheduler for a server that stays running (your laptop, or a host such as Railway): one timer inside the app checks the due wallets every minute, with no browser
 * open and nothing external calling it. Started once per process. It does not start on Vercel, where the server is not kept running and /api/cron/check is called from
 * outside instead, or when REPLAY_SCHEDULER=off.
 */
export function startScheduler(): void {
  const g = globalThis as { __replayScheduler?: boolean };
  if (g.__replayScheduler || process.env.VERCEL || process.env.REPLAY_SCHEDULER === "off") return;
  g.__replayScheduler = true;
  let busy = false;
  const tick = async () => {
    if (busy) return; // a slow run is never started over by the next minute
    busy = true;
    try {
      await runDueChecks(40_000);
    } catch (e) {
      console.error("scheduled check failed:", e instanceof Error ? e.message : "unknown error");
    }
    try {
      await settleDemoPerps(10_000);
    } catch (e) {
      console.error("demo keeper failed:", e instanceof Error ? e.message : "unknown error");
    } finally {
      busy = false;
    }
  };
  // Copy trading is quick. Followed traders are looked at every two seconds, and the moment Hyperliquid reports a fill of one of them (a live feed, for the ten
  // most followed) that trader is looked at at once, so a copy starts within a fraction of a second. Fills that arrive during a pass are looked at right after it.
  let copying = false;
  const woken = new Set<string>();
  const copyTick = async (lead?: string) => {
    if (lead) woken.add(lead);
    if (copying) return;
    copying = true;
    try {
      do {
        const leads = lead || woken.size ? [...woken] : undefined;
        woken.clear();
        lead = undefined;
        await runCopyPass(leads);
      } while (woken.size > 0);
    } catch (e) {
      console.error("copy pass failed:", e instanceof Error ? e.message : "unknown error");
    } finally {
      copying = false;
    }
  };
  setInterval(() => void copyTick(), COPY_EVERY_MS).unref?.();
  startFillFeed({ followed: async () => (await getStores().copy.activeSubs()).map((s) => s.lead), onFill: (lead) => void copyTick(lead) });
  setTimeout(() => void tick(), 10_000);
  setInterval(() => void tick(), EVERY_MS).unref?.();
}

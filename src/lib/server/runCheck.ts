import type { Alert } from "../cotrader/rules.ts";
import { checkWallet, type CheckDeps } from "../watch/check.ts";
import { toPublic, type PublicWatch } from "../watch/public.ts";
import type { Watch } from "../watch/types.ts";
import { alertPayload, notifyAccount } from "./notify.ts";
import { getStores } from "./stores.ts";

/** The checks under way, so the same wallet is never checked twice at once (two tabs, the page and the scheduler, a webhook arriving mid-check). Shared by the whole process. */
function runningSet(): Set<string> {
  const g = globalThis as { __replayRunning?: Set<string> };
  return (g.__replayRunning ??= new Set<string>());
}

export interface RunResult {
  watch: PublicWatch;
  /** The alerts that were new in this check (already stored, and pushed to the account's browsers). */
  newAlerts: Alert[];
  baseline?: boolean;
  /** Why the wallet was left as it was, when it was: it was checked a moment ago, or a check is already running. */
  skipped?: "recent" | "running";
  /** Set when the wallet could not be read right now. It is simply tried again next time. */
  error?: string;
}

export interface RunOptions {
  /** A wallet checked within this many seconds is left alone. Default 20. */
  minGapSeconds?: number;
  /** The person's time zone, when the caller knows it (the page does). Remembered for the checks that run without the page. */
  utcOffsetMinutes?: number;
}

/**
 * Checks one watched wallet and keeps the result: stores the new state, memory and positions, stores the alerts that are new, and pushes them to the account's
 * browsers. The page, the scheduler and the webhook all come through here, so they behave the same.
 */
export async function runCheck(watch: Watch, deps: CheckDeps, o: RunOptions = {}): Promise<RunResult> {
  const { watches } = getStores();
  const now = deps.now();
  if (watch.state && now - watch.state.checkedAt < (o.minGapSeconds ?? 20)) return { watch: toPublic(watch), newAlerts: [], skipped: "recent" };
  const running = runningSet();
  if (running.has(watch.id)) return { watch: toPublic(watch), newAlerts: [], skipped: "running" };
  running.add(watch.id);
  try {
    const offset = o.utcOffsetMinutes ?? watch.utcOffsetMinutes;
    const outcome = await checkWallet(watch, deps, { utcOffsetMinutes: offset });
    await watches.update(watch.accountId, watch.id, { state: outcome.state, memory: outcome.memory, view: outcome.view, resultToday: outcome.resultToday, utcOffsetMinutes: offset });
    const newAlerts = await watches.addAlerts(watch.accountId, watch.id, outcome.alerts);
    await notifyAccount(watch.accountId, newAlerts.map(alertPayload));
    const saved = await watches.get(watch.accountId, watch.id);
    return { watch: toPublic(saved ?? watch), newAlerts, baseline: outcome.baseline };
  } catch (e) {
    console.error("watch check failed:", e instanceof Error ? e.message : "unknown error");
    return { watch: toPublic(watch), newAlerts: [], error: "Couldn't read this wallet right now. It will be tried again." };
  } finally {
    running.delete(watch.id);
  }
}

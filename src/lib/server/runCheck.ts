import type { Alert } from "../cotrader/rules.ts";
import { checkWallet, type CheckDeps } from "../watch/check.ts";
import { toPublic, type PublicWatch } from "../watch/public.ts";
import type { Watch } from "../watch/types.ts";
import { alertPayload, notifyAccount } from "./notify.ts";
import { getStores } from "./stores.ts";

/** The checks under way, so the same wallet is never checked twice at once (two tabs, the page and the scheduler, a webhook arriving mid-check). Shared by the whole process. */
function runningSet(): Map<string, number> {
  // A new key: an earlier version kept a Set here, and a dev server that reloads keeps the old value of a global.
  const g = globalThis as { __replayRunningAt?: Map<string, number> };
  return (g.__replayRunningAt ??= new Map<string, number>());
}

/** A check that has been going this long is taken to be stuck (a lookup that never answered), so it no longer blocks the next one. */
const STUCK_AFTER_MS = 120_000;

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
  /** Also sync the other accounts' copies of the same wallet (default true). Set by the sync itself, so it does not go on for ever. */
  propagate?: boolean;
}

/**
 * The same wallet can be watched by several accounts, each with its own copy (its own rules and alerts). Syncing one syncs the others straight after: what was read is shared (see
 * getCheckDeps), so they come out with the same state, prices and figures, and nobody sees a different portfolio or P&L for the same wallet because their copy was synced at another moment.
 */
async function syncSiblings(watch: Watch, deps: CheckDeps, o: RunOptions): Promise<void> {
  if (o.propagate === false) return;
  try {
    const others = (await getStores().watches.byChainWallets(watch.chain, [watch.wallet])).filter((w) => w.id !== watch.id);
    for (const other of others) await runCheck(other, deps, { propagate: false });
  } catch (e) {
    console.error("syncing the other copies of a wallet failed:", e instanceof Error ? e.message : "unknown error");
  }
}

/**
 * Checks one watched wallet and keeps the result: stores the new state, memory and positions, stores the alerts that are new, and pushes them to the account's
 * browsers. The page, the scheduler and the webhook all come through here, so they behave the same.
 */
export async function runCheck(watch: Watch, deps: CheckDeps, o: RunOptions = {}): Promise<RunResult> {
  const { watches } = getStores();
  const now = deps.now();
  if (watch.state && now - watch.state.checkedAt < (o.minGapSeconds ?? 20)) {
    await syncSiblings(watch, deps, o); // this one is fresh, but another account's copy of the wallet may not be
    return { watch: toPublic(watch), newAlerts: [], skipped: "recent" };
  }
  const running = runningSet();
  const since = running.get(watch.id);
  if (since !== undefined && Date.now() - since < STUCK_AFTER_MS) return { watch: toPublic(watch), newAlerts: [], skipped: "running" };
  const mine = Date.now();
  running.set(watch.id, mine);
  try {
    const offset = o.utcOffsetMinutes ?? watch.utcOffsetMinutes;
    const outcome = await checkWallet(watch, deps, { utcOffsetMinutes: offset });
    await watches.update(watch.accountId, watch.id, { state: outcome.state, memory: outcome.memory, view: outcome.view, resultToday: outcome.resultToday, utcOffsetMinutes: offset });
    const newAlerts = await watches.addAlerts(watch.accountId, watch.id, outcome.alerts);
    await notifyAccount(watch.accountId, newAlerts.map(alertPayload));
    const saved = await watches.get(watch.accountId, watch.id);
    await syncSiblings(watch, deps, o);
    return { watch: toPublic(saved ?? watch), newAlerts, baseline: outcome.baseline };
  } catch (e) {
    const message = e instanceof Error ? e.message : "unknown error";
    console.error("watch check failed:", message);
    // Record that a check ran (and why it failed) so the card is not stuck on "reading for the first time" and the page does not keep polling.
    await watches.update(watch.accountId, watch.id, {
      state: { ...(watch.state ?? { trades: [], receives: [], newestSig: null }), checkedAt: now, lastError: "Couldn't read this wallet right now. It will be tried again." },
    });
    const saved = await watches.get(watch.accountId, watch.id);
    return { watch: toPublic(saved ?? watch), newAlerts: [], error: "Couldn't read this wallet right now. It will be tried again." };
  } finally {
    if (running.get(watch.id) === mine) running.delete(watch.id);
  }
}

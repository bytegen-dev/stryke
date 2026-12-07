import { runCopyPass } from "./copyWorker.ts";
import { startFillFeed } from "./fillFeed.ts";
import { getStores } from "./stores.ts";

const COPY_EVERY_MS = 2_000;

/**
 * Copy trading's timers, for a server that stays running: followed traders are looked at every two seconds, and the moment Hyperliquid reports a fill of one of them (a
 * live feed, for the ten most followed) that trader is looked at at once, so a copy starts within a fraction of a second. Fills that arrive during a pass are looked at
 * right after it. Started by the app's scheduler, or on its own by `scripts/copy-worker.ts`.
 */
export function startCopyLoop(): void {
  const g = globalThis as { __replayCopyLoop?: boolean };
  if (g.__replayCopyLoop) return;
  g.__replayCopyLoop = true;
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
}

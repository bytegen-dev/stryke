import { coinRefOf, type Gecko } from "./coingecko.ts";
import { dueHorizons, GIVE_UP_AFTER_MS, goneStale, scoreFor } from "./score.ts";
import type { JournalStore } from "./store.ts";
import type { JournalEntry, JournalScore } from "./types.ts";

/**
 * Does the journal's waiting work for one entry: calls a suggestion nobody answered skipped, finds the price it was made at, and takes each score whose time has come. A price
 * that cannot be found is tried again until two days after its time, then recorded as missing so it is not asked for again. Returns the patch it saved, or null when there was
 * nothing to do.
 */
export async function settleEntry(entry: JournalEntry, store: JournalStore, gecko: Gecko, nowMs: number): Promise<{ status?: JournalEntry["status"]; entryPrice?: number | null; scores?: JournalScore[] } | null> {
  const patch: { status?: JournalEntry["status"]; entryPrice?: number | null; scores?: JournalScore[] } = {};
  if (goneStale(entry, nowMs)) patch.status = "skipped";

  const horizons = dueHorizons(entry, nowMs);
  if (horizons.length) {
    const ref = coinRefOf(entry);
    if (!ref) {
      // Nothing to price it with: finish it, so it is not looked at again.
      patch.scores = [...entry.scores, ...horizons.map((h) => scoreFor(entry, null, h, null, nowMs))];
    } else if (gecko.configured) {
      let entryPrice = entry.entryPrice;
      if (entryPrice === null) {
        entryPrice = await gecko.priceAt(ref, entry.createdAt / 1000);
        if (entryPrice !== null) patch.entryPrice = entryPrice;
      }
      const scores = [...entry.scores];
      for (const h of horizons) {
        const at = entry.createdAt + h * 1000;
        const price = entryPrice === null ? null : await gecko.priceAt(ref, at / 1000);
        const expired = nowMs - at > GIVE_UP_AFTER_MS;
        // The price may simply not be there yet: try again later, unless it has been too long.
        if ((price === null || entryPrice === null) && !expired) continue;
        scores.push(scoreFor(entry, entryPrice, h, price, nowMs));
      }
      if (scores.length !== entry.scores.length) patch.scores = scores;
    }
  }
  if (!patch.status && patch.entryPrice === undefined && !patch.scores) return null;
  await store.update(entry.id, patch);
  return patch;
}

/** Works through the entries that are due, for at most `budgetMs`. Returns how many it changed. */
export async function settleDue(store: JournalStore, gecko: Gecko, budgetMs: number, nowMs = Date.now(), batch = 25): Promise<number> {
  const started = Date.now();
  let changed = 0;
  for (const entry of await store.due(nowMs, batch)) {
    if (Date.now() - started > budgetMs) break;
    try {
      if (await settleEntry(entry, store, gecko, nowMs)) changed++;
    } catch (e) {
      console.error("journal settle failed:", e instanceof Error ? e.message : "unknown error");
    }
  }
  return changed;
}

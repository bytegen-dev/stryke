/** How old a wallet's last sync may be (seconds) before opening the app syncs it. A check reads only what is new, so this is cheap; the server also skips a wallet checked in the last 20 seconds. */
export const STALE_AFTER_SECONDS = 90;

/** Sent when the sync on opening has finished, so the screens that are showing wallets read what it stored. */
export const SYNCED_EVENT = "replay:synced";

/**
 * Whether any wallet is due a sync: it has been read before (a first read is the Wallets screen's job, as it can take a minute and has its own wording) and its last sync is older
 * than the limit. A wallet whose last attempt failed counts too: it is simply tried again. `checkedAt` is seconds since 1970, or null when it has never been checked.
 */
export function anyStale(watches: { checkedAt: number | null }[], now: number, limit = STALE_AFTER_SECONDS): boolean {
  return watches.some((w) => w.checkedAt !== null && now - w.checkedAt > limit);
}

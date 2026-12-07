/**
 * Hyperliquid's live feed of a trader's fills (websocket, channel `userFills`). Pure: these read its messages and choose which traders to listen to, so each rule is
 * tested on its own.
 */

/** Hyperliquid lets one IP listen to this many different traders on a websocket. */
export const MAX_FEED_TRADERS = 10;

/** The trader a message says has new fills, lowercase, or null for anything else (the first message of a subscription is the trader's past fills, not news). */
export function freshFillsOf(message: unknown): string | null {
  const m = message as { channel?: unknown; data?: { isSnapshot?: unknown; user?: unknown; fills?: unknown } } | null;
  if (!m || m.channel !== "userFills" || !m.data || m.data.isSnapshot === true) return null;
  if (typeof m.data.user !== "string" || !/^0x[0-9a-fA-F]{40}$/.test(m.data.user)) return null;
  if (!Array.isArray(m.data.fills) || m.data.fills.length === 0) return null;
  return m.data.user.toLowerCase();
}

/** The traders to listen to: the ones most followed first, at most `MAX_FEED_TRADERS`. The rest are still looked at by the regular checks. */
export function leadsToListenTo(followed: string[], max = MAX_FEED_TRADERS): string[] {
  const count = new Map<string, number>();
  for (const l of followed) count.set(l.toLowerCase(), (count.get(l.toLowerCase()) ?? 0) + 1);
  return [...count].sort((a, b) => b[1] - a[1]).slice(0, max).map(([l]) => l);
}

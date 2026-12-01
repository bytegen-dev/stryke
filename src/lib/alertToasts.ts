import type { Tone } from "./sound.ts";
import { ALERT_KINDS } from "./alertKinds.ts";
import type { ToastItem } from "./toasts.ts";
import type { StoredAlert } from "./watch/types.ts";

/** Alerts older than this when first seen are not announced: they happened while the person was away, and are on the Alerts screen. */
export const RECENT_SECONDS = 180;
/** The most messages shown for one batch of alerts: more are folded into one saying how many. */
export const MAX_TOASTS = 3;

export interface Batch {
  /** The messages to show, oldest first. */
  toasts: ToastItem[];
  /** The tone the one sound for the batch should have: the most serious in it. */
  tone: Tone | null;
  /** The highest alert id now seen, to remember. */
  newestId: number | null;
  /** The new, recent alerts about a position that has just opened, for the CoTrader to ask about. */
  opened: StoredAlert[];
}

const toneOf = (a: StoredAlert): Tone => {
  const kind = ALERT_KINDS[a.kind] ?? ALERT_KINDS.opened;
  return a.severity === "alert" && kind.tone === "muted" ? "bad" : kind.tone;
};

/** The order of how much a tone should be heard over another. */
const RANK: Record<Tone, number> = { bad: 3, warn: 2, good: 1, muted: 0 };

/**
 * From the alerts now on the server and the highest id already seen: the new, recent ones as messages. With nothing seen yet (the first look) nothing is announced and the
 * newest is only remembered, so opening the app never replays the past.
 */
export function newAlertsToShow(alerts: StoredAlert[], seenId: number | null, now: number): Batch {
  const newest = alerts.reduce<number | null>((m, a) => (m === null || a.id > m ? a.id : m), null);
  if (seenId === null) return { toasts: [], tone: null, newestId: newest, opened: [] };
  const fresh = alerts.filter((a) => a.id > seenId && now - a.at <= RECENT_SECONDS).sort((a, b) => a.id - b.id);
  const shown = fresh.length > MAX_TOASTS ? fresh.slice(0, MAX_TOASTS - 1) : fresh;
  const toasts: ToastItem[] = shown.map((a) => ({ id: `alert:${a.id}`, title: a.title, body: a.body, tone: toneOf(a), kind: a.kind, href: "/alerts", silent: true }));
  if (fresh.length > MAX_TOASTS) toasts.push({ id: `alerts:${fresh[MAX_TOASTS - 1].id}`, title: `${fresh.length - shown.length} more alerts`, body: "Open Alerts to see them.", tone: "muted", kind: "info", href: "/alerts", silent: true });
  const tone = fresh.length ? fresh.map(toneOf).sort((a, b) => RANK[b] - RANK[a])[0] : null;
  return { toasts, tone, newestId: newest !== null && seenId !== null ? Math.max(newest, seenId) : newest, opened: fresh.filter((a) => a.kind === "opened" && !!a.mint) };
}

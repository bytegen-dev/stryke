/**
 * Which alerts the person has not looked at yet. An alert counts as seen once its number is at or below the newest one they have looked at (alert numbers only go
 * up). With nothing remembered yet, every alert so far counts as seen, so a new device or browser starts at zero and counts only what arrives after.
 */

/** The number of the newest alert, or 0 when there are none. */
export const newestAlertId = (alerts: { id: number }[]): number => alerts.reduce((m, a) => Math.max(m, a.id), 0);

/** The alerts that arrived after the last one looked at. `seenUpTo` is null before anything has been remembered. */
export function unseenAlerts<T extends { id: number }>(alerts: T[], seenUpTo: number | null): T[] {
  return seenUpTo === null ? [] : alerts.filter((a) => a.id > seenUpTo);
}

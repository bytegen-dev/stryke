/**
 * How long ago a chat message was sent, for the small line under it: "just now" for the first half minute, then "30 seconds ago", "1 minute ago" and so on up to
 * "5 hours ago", and from six hours on the time of the message itself (with the day when it was not today).
 */
export function messageAgo(at: number, now: number): string {
  const s = Math.max(0, Math.floor((now - at) / 1000));
  if (s < 30) return "just now";
  if (s < 60) return "30 seconds ago";
  const m = Math.floor(s / 60);
  if (m < 60) return `${m} minute${m === 1 ? "" : "s"} ago`;
  const h = Math.floor(m / 60);
  if (h < 6) return `${h} hour${h === 1 ? "" : "s"} ago`;
  const d = new Date(at);
  const time = d.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  return d.toDateString() === new Date(now).toDateString() ? time : `${d.toLocaleDateString([], { month: "short", day: "numeric" })}, ${time}`;
}

/** The full time and date of a message, for the tooltip on its relative time. */
export function messageFull(at: number): string {
  return new Date(at).toLocaleString([], { weekday: "short", year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", second: "2-digit" });
}

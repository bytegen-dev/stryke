import type { Payload } from "../push/notify.ts";

/**
 * A notification as the person's default CoTrader says it: its name on top, what happened underneath. Alerts, copy trading and the rest all arrive this way, so the app feels
 * like one CoTrader that is always watching, not a set of separate systems.
 */
export function inVoiceOf(name: string, p: Payload): Payload {
  const title = p.title.trim().replace(/[.!?:]+$/, "");
  return { ...p, title: name, body: [title, p.body.trim()].filter(Boolean).join(". ") };
}

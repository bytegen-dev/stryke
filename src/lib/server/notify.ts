import type { Alert } from "../cotrader/rules.ts";
import { createNotifier, getVapid, webPushSender, type Payload } from "../push/notify.ts";
import { getStores } from "./stores.ts";

/** An alert as a notification: its title and body, a tag so the same alert replaces itself, and a tap that opens the watch page. */
export const alertPayload = (a: Alert): Payload => ({ title: a.title, body: a.body, url: "/wallets", tag: a.key });

type Notifier = ReturnType<typeof createNotifier>;

/** The notifier, built once. Null when push is not set up (no VAPID keys): then nothing is sent and nothing breaks. */
function notifier(): Notifier | null {
  const g = globalThis as { __replayNotifier?: Notifier | null };
  if (g.__replayNotifier !== undefined) return g.__replayNotifier;
  const vapid = getVapid();
  return (g.__replayNotifier = vapid ? createNotifier(getStores().push, webPushSender(vapid)) : null);
}

/**
 * Pushes these payloads to the account's browsers. Does nothing when push is not set up. Never throws. Says how many were accepted by the push service and how many
 * browsers it said were gone, or null when nothing was attempted.
 */
export async function notifyAccount(accountId: string, payloads: Payload[]): Promise<{ sent: number; removed: number } | null> {
  if (payloads.length === 0) return null;
  try {
    return (await notifier()?.notify(accountId, payloads)) ?? null;
  } catch (e) {
    console.error("notify failed:", e instanceof Error ? e.message : "unknown error");
    return null;
  }
}

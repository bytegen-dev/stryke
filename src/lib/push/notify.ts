import { sendNotification, setVapidDetails } from "web-push";
import type { PushStore, PushSub } from "./store.ts";

/**
 * Push notifications: a message that reaches the person's phone or computer even when the app is closed. The browser's push service delivers it (Google's for
 * Chrome, Apple's for Safari, Mozilla's for Firefox), and the app's service worker shows it. The message is encrypted for that one browser.
 *
 *   VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY   the app's identity to the push services (`pnpm vapid` makes a pair)
 *   VAPID_SUBJECT                          a mailto: or https: address the push services can reach the operator on
 */

export interface Payload {
  title: string;
  body: string;
  /** Where tapping the notification goes (a path on the site). */
  url?: string;
  /** A notification with the same tag replaces the one already showing, so the same alert never stacks up. */
  tag?: string;
}

export interface Vapid {
  publicKey: string;
  privateKey: string;
  subject: string;
}

/** The VAPID settings from the environment, or null when push is not set up. */
export function getVapid(): Vapid | null {
  const publicKey = process.env.VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null;
}

/** Sends one encrypted message to one browser. Throws with a `statusCode` when the push service refuses (404 or 410: that browser is gone). */
export type Sender = (sub: PushSub, message: string) => Promise<void>;

export function webPushSender(vapid: Vapid): Sender {
  setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
  return async (sub, message) => {
    await sendNotification({ endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } }, message, { TTL: 3600, urgency: "high" });
  };
}

/** The most notifications sent for one batch of alerts: more than this would only be noise, so the rest are folded into one. */
export const MAX_PER_BATCH = 3;

/** A batch of alerts as at most MAX_PER_BATCH notifications: the first ones as they are, and when there are more, the last slot says how many were left. */
export function fold(payloads: Payload[]): Payload[] {
  if (payloads.length <= MAX_PER_BATCH) return payloads;
  const shown = payloads.slice(0, MAX_PER_BATCH - 1);
  const rest = payloads.length - shown.length;
  return [...shown, { title: `${rest} more alerts`, body: "Open the app to see them.", url: "/wallets", tag: "more" }];
}

export function createNotifier(store: PushStore, send: Sender) {
  return {
    /** Sends the payloads to each of the account's browsers. A browser the push service says is gone is forgotten. Never throws: a failed push must not undo a check. */
    async notify(accountId: string, payloads: Payload[]): Promise<{ sent: number; removed: number }> {
      let sent = 0;
      let removed = 0;
      const subs = await store.list(accountId);
      for (const sub of subs) {
        for (const p of fold(payloads)) {
          try {
            await send(sub, JSON.stringify(p));
            sent++;
          } catch (e) {
            const status = (e as { statusCode?: number } | null)?.statusCode;
            if (status === 404 || status === 410) {
              await store.removeEndpoint(sub.endpoint);
              removed++;
              break; // the rest for this browser would fail the same way
            }
            console.error("push failed:", status ?? (e instanceof Error ? e.message : "unknown error"));
          }
        }
      }
      return { sent, removed };
    },
  };
}

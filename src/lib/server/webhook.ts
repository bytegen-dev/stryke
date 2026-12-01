import { syncHeliusWebhook, type WebhookConfig } from "../watch/webhook.ts";
import { getStores } from "./stores.ts";

/**
 * Where Helius should send events, and the secret it sends back:
 *
 *   HELIUS_API_KEY, HELIUS_WEBHOOK_SECRET   (a long random string)
 *   WEBHOOK_PUBLIC_URL                      the app's public https address; its /api/webhooks/helius is what Helius calls. Falls back to NEXT_PUBLIC_SITE_URL, and exists
 *                                           so a tunnel to a local server can receive events without changing the address used for sign-in.
 *
 * Null when any is missing or the address is not a public https one (Helius cannot reach localhost): then wallets are only checked by the page and the scheduler.
 */
export function webhookConfig(): WebhookConfig | null {
  const apiKey = process.env.HELIUS_API_KEY;
  const secret = process.env.HELIUS_WEBHOOK_SECRET;
  const site = process.env.WEBHOOK_PUBLIC_URL || process.env.NEXT_PUBLIC_SITE_URL;
  if (!apiKey || !secret || !site) return null;
  try {
    const u = new URL(site);
    if (u.protocol !== "https:" || u.hostname === "localhost") return null;
    return { apiKey, secret, url: `${u.origin}/api/webhooks/helius` };
  } catch {
    return null;
  }
}

/** Tells Helius to watch every wallet being watched, now. Called after a wallet is added or removed. Never throws: if it fails the wallet is still checked by the page and the scheduler. */
export async function syncWebhookNow(): Promise<void> {
  const cfg = webhookConfig();
  if (!cfg) return;
  try {
    await syncHeliusWebhook(await getStores().watches.walletsOn("solana"), cfg);
  } catch (e) {
    console.error("webhook sync failed:", e instanceof Error ? e.message : "unknown error");
  }
}

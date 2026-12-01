import { isSolanaAddress } from "../base58.ts";
import { fetchRetry, type Fetch } from "../prices/net.ts";

/**
 * Real-time detection through Helius webhooks. Helius watches a list of wallet addresses for us and sends a message to this app whenever one of them has a
 * transaction, within seconds. The message only says "something happened to this wallet": the check that is already there reads what it was, so what the app trusts
 * is the chain, not the message.
 *
 * Helius does not sign what it sends. The only protection is a secret we give it (`authHeader`) which it sends back as the Authorization header, so the receiver
 * refuses anything without it. Creating or editing a webhook through the API costs Helius credits (100 each at the time of writing), so the list is only changed
 * when it really differs.
 */

/** The wallet addresses a webhook payload mentions (the fee payer, accounts, and both sides of any transfer), each once. A bad payload gives none. */
export function affectedWallets(payload: unknown, max = 500): string[] {
  if (!Array.isArray(payload)) return [];
  const found = new Set<string>();
  const add = (x: unknown) => {
    if (found.size < max && typeof x === "string" && isSolanaAddress(x)) found.add(x);
  };
  for (const tx of payload as Record<string, unknown>[]) {
    if (!tx || typeof tx !== "object") continue;
    add(tx.feePayer);
    for (const a of (Array.isArray(tx.accountData) ? tx.accountData : []) as { account?: unknown }[]) add(a?.account);
    for (const t of [...(Array.isArray(tx.tokenTransfers) ? tx.tokenTransfers : []), ...(Array.isArray(tx.nativeTransfers) ? tx.nativeTransfers : [])] as { fromUserAccount?: unknown; toUserAccount?: unknown }[]) {
      add(t?.fromUserAccount);
      add(t?.toUserAccount);
    }
  }
  return [...found];
}

export interface WebhookConfig {
  apiKey: string;
  /** The public address Helius sends to, such as "https://app.example/api/webhooks/helius". */
  url: string;
  /** The secret Helius sends back in the Authorization header. */
  secret: string;
  fetchImpl?: Fetch;
}

const BASE = "https://api.helius.xyz/v0/webhooks";

interface Existing {
  webhookID: string;
  webhookURL: string;
  accountAddresses?: string[];
}

/**
 * Makes Helius's webhook for this app watch exactly these addresses: it finds the app's webhook by its address and edits it, or creates it when there is none, or
 * leaves it alone when it already watches the same addresses. With no addresses nothing is done. Throws when Helius refuses.
 */
export async function syncHeliusWebhook(addresses: string[], cfg: WebhookConfig): Promise<{ action: "created" | "updated" | "unchanged" | "skipped"; id?: string }> {
  if (addresses.length === 0) return { action: "skipped" };
  const fetchImpl: Fetch = cfg.fetchImpl ?? ((u, i) => fetch(u, i));
  const key = encodeURIComponent(cfg.apiKey);
  const call = async (method: string, path: string, body?: unknown) => {
    const res = await fetchRetry(fetchImpl, `${BASE}${path}?api-key=${key}`, { method, headers: { "content-type": "application/json" }, ...(body ? { body: JSON.stringify(body) } : {}) });
    if (!res.ok) throw new Error(`Helius webhooks ${method} answered ${res.status}`);
    return res.json() as Promise<unknown>;
  };

  const list = (await call("GET", "")) as Existing[];
  const mine = Array.isArray(list) ? list.find((w) => w.webhookURL === cfg.url) : undefined;
  const wanted = [...new Set(addresses)].sort();
  const body = { webhookURL: cfg.url, transactionTypes: ["ANY"], accountAddresses: wanted, webhookType: "enhanced", authHeader: cfg.secret };
  if (!mine) {
    const created = (await call("POST", "", body)) as { webhookID?: string };
    return { action: "created", id: created.webhookID };
  }
  const has = [...(mine.accountAddresses ?? [])].sort();
  if (has.length === wanted.length && has.every((a, i) => a === wanted[i])) return { action: "unchanged", id: mine.webhookID };
  await call("PUT", `/${encodeURIComponent(mine.webhookID)}`, body);
  return { action: "updated", id: mine.webhookID };
}

import assert from "node:assert/strict";
import { test } from "node:test";
import { affectedWallets, syncHeliusWebhook } from "../src/lib/watch/webhook.ts";

const A = "6uveS87KDFb7ahtR31ZZhppHuRdidoM4ujDE3x9zniM";
const B = "DfMxre4cKmvogbLrPigxmibVTTQDuzjdXojWzjCXXhzj";
const C = "GKaWJkSUgraALkF5GaCNpomH9ed3Vz6xnKR62WFkpump";
const URL_ = "https://app.example/api/webhooks/helius";

test("the wallets a webhook payload mentions are collected once each, from the fee payer, the accounts and both sides of transfers", () => {
  const payload = [
    { feePayer: A, accountData: [{ account: B }, { account: A }], tokenTransfers: [{ fromUserAccount: B, toUserAccount: C }], nativeTransfers: [{ fromUserAccount: A, toUserAccount: "not an address" }] },
    { feePayer: C },
  ];
  assert.deepEqual(affectedWallets(payload).sort(), [A, B, C].sort());
});

test("a payload that is not a list of transactions mentions no wallets, and junk entries are skipped", () => {
  assert.deepEqual(affectedWallets(null), []);
  assert.deepEqual(affectedWallets({ feePayer: A }), []);
  assert.deepEqual(affectedWallets("nonsense"), []);
  assert.deepEqual(affectedWallets([null, 5, "x", { feePayer: 12, accountData: "no", tokenTransfers: [null] }]), []);
  assert.equal(affectedWallets([{ accountData: Array.from({ length: 50 }, () => ({ account: A })) }]).length, 1);
  assert.equal(affectedWallets([{ accountData: [{ account: A }, { account: B }, { account: C }] }], 2).length, 2); // a cap on how many
});

/** A fake Helius: it holds a list of webhooks, answers the calls the app makes, and writes each call down. */
function fakeHelius(webhooks: { webhookID: string; webhookURL: string; accountAddresses?: string[] }[], failWith?: number) {
  const calls: { method: string; path: string; body?: Record<string, unknown> }[] = [];
  const fetchImpl = async (url: string | URL | Request, init?: RequestInit) => {
    const u = new URL(String(url));
    const method = init?.method ?? "GET";
    calls.push({ method, path: u.pathname, body: init?.body ? JSON.parse(String(init.body)) : undefined });
    assert.ok(u.searchParams.get("api-key"), "the key goes in the query");
    if (failWith) return new Response("no", { status: failWith });
    if (method === "GET") return Response.json(webhooks);
    if (method === "POST") return Response.json({ webhookID: "new-id" });
    return Response.json({});
  };
  return { fetchImpl: fetchImpl as typeof fetch, calls };
}
const cfg = (fetchImpl: typeof fetch) => ({ apiKey: "key", url: URL_, secret: "shh", fetchImpl });

test("with nothing to watch nothing is asked of Helius", async () => {
  const h = fakeHelius([]);
  assert.deepEqual(await syncHeliusWebhook([], cfg(h.fetchImpl)), { action: "skipped" });
  assert.equal(h.calls.length, 0);
});

test("when the app has no webhook yet one is created, watching the wallets, with the secret as its auth header", async () => {
  const h = fakeHelius([{ webhookID: "other", webhookURL: "https://someone.else/hook" }]);
  assert.deepEqual(await syncHeliusWebhook([B, A, A], cfg(h.fetchImpl)), { action: "created", id: "new-id" });
  assert.deepEqual(h.calls.map((c) => c.method), ["GET", "POST"]);
  assert.deepEqual(h.calls[1].body, { webhookURL: URL_, transactionTypes: ["ANY"], accountAddresses: [A, B].sort(), webhookType: "enhanced", authHeader: "shh" });
});

test("when the app's webhook already watches the same wallets nothing is changed (a change costs credits)", async () => {
  const h = fakeHelius([{ webhookID: "mine", webhookURL: URL_, accountAddresses: [B, A] }]);
  assert.deepEqual(await syncHeliusWebhook([A, B], cfg(h.fetchImpl)), { action: "unchanged", id: "mine" });
  assert.deepEqual(h.calls.map((c) => c.method), ["GET"]);
});

test("when the wallets differ the app's own webhook is edited, not another one", async () => {
  const h = fakeHelius([{ webhookID: "other", webhookURL: "https://someone.else/hook", accountAddresses: [C] }, { webhookID: "mine", webhookURL: URL_, accountAddresses: [A] }]);
  assert.deepEqual(await syncHeliusWebhook([A, B], cfg(h.fetchImpl)), { action: "updated", id: "mine" });
  assert.deepEqual(h.calls.map((c) => `${c.method} ${c.path}`), ["GET /v0/webhooks", "PUT /v0/webhooks/mine"]);
  assert.deepEqual(h.calls[1].body?.accountAddresses, [A, B].sort());
});

test("when Helius refuses, the sync throws, so the caller can note it and carry on", async () => {
  await assert.rejects(syncHeliusWebhook([A], cfg(fakeHelius([], 401).fetchImpl)), /answered 401/);
});

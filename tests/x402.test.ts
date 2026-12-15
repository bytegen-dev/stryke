import assert from "node:assert/strict";
import { test } from "node:test";
import { createMemoryAgentWalletStore } from "../src/lib/agentWallet/store.ts";
import { USDC, type AgentWalletDeps } from "../src/lib/server/agentWallet.ts";
import { payForResource } from "../src/lib/server/x402.ts";

const WALLET = "9xQeWvG816bUx9EPjHmaT23yvVM2ZWbrrpZb9PusVFin";
const PAY_TO = "2wKupLR9q6wXYppw8Gr2NvWxKBUqm4PPJKkQfoxHDBg4";
const SPONSOR = "EwWqGE4ZFKLofuestmU4LDdK7XM1N4ALgdZccwYugwGd";

async function setup(amount: string) {
  const agentWallets = createMemoryAgentWalletStore();
  await agentWallets.create({ accountId: "a", agentId: "g", walletId: "w", address: WALLET, maxOrderUsd: 10, maxDayUsd: 50, stopped: false, createdAt: 0 });
  const headers: Record<string, string>[] = [];
  let signed = 0;
  const required = { x402Version: 2, resource: { url: "https://api.test/x" }, accepts: [{ scheme: "exact", network: "solana:5eykt4UsFv8P8NJdTREpY1vzqKqZKvdp", asset: USDC, amount, payTo: PAY_TO, extra: { feePayer: SPONSOR } }] };
  const deps = {
    stores: { agentWallets },
    now: () => 1_000,
    sign: async (_id: string, tx: string) => (signed++, tx),
    rpc: async (method: string) => {
      if (method === "getBalance") return { value: 1e7 };
      if (method === "getLatestBlockhash") return { value: { blockhash: "EZ3rST5dvHmbanh75jc4PuLfV96vp9fEYBVeNk4FfM1k", lastValidBlockHeight: 1 } };
      return { value: [{ account: { data: { parsed: { info: { mint: USDC, tokenAmount: { amount: "5000000", decimals: 6, uiAmount: 5 } } } } } }] };
    },
    fetch: async (_url: string, init: { headers: Record<string, string> }) => {
      headers.push(init.headers);
      return init.headers["PAYMENT-SIGNATURE"] ? new Response("the data") : new Response("", { status: 402, headers: { "payment-required": Buffer.from(JSON.stringify(required)).toString("base64") } });
    },
  } as unknown as AgentWalletDeps;
  return { deps, headers, signed: () => signed, agentWallets };
}

test("it pays the asked price and returns the resource, counted against the day", async () => {
  const s = await setup("10000");
  const r = await payForResource("a", "g", "https://api.test/x", s.deps, async () => true);
  assert.equal(r.paid_usd, 0.01);
  assert.equal(r.content, "the data");
  assert.equal(s.signed(), 1);
  assert.equal(await s.agentWallets.spentToday("g", 2_000), 0.01);
});

test("a price over the cap, or an address that is not public https, is never signed for", async () => {
  const s = await setup("5000000");
  await assert.rejects(payForResource("a", "g", "https://api.test/x", s.deps, async () => true), /allowed/);
  await assert.rejects(payForResource("a", "g", "http://api.test/x", s.deps, async () => true), /public https/);
  await assert.rejects(payForResource("a", "g", "https://internal/x", s.deps, async () => false), /public https/);
  assert.equal(s.signed(), 0);
});

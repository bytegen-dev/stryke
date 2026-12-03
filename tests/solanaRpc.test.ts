import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { solanaAdapter } from "../src/lib/chain/solana.ts";
import { solanaEndpoints, solanaRpc } from "../src/lib/chain/solanaRpc.ts";

const KEYS = ["ALCHEMY_API_KEY", "HELIUS_API_KEY", "SOLANA_RPC_URL", "PAPER_RPC_URL"] as const;
const saved: Record<string, string | undefined> = {};
const realFetch = globalThis.fetch;

beforeEach(() => {
  for (const k of KEYS) {
    saved[k] = process.env[k];
    delete process.env[k];
  }
});
afterEach(() => {
  for (const k of KEYS) {
    if (saved[k] === undefined) delete process.env[k];
    else process.env[k] = saved[k];
  }
  globalThis.fetch = realFetch;
});

test("paper trading (devnet) never asks Helius", () => {
  process.env.HELIUS_API_KEY = "h";
  process.env.ALCHEMY_API_KEY = "a";
  const urls = solanaEndpoints("devnet");
  assert.ok(urls.every((u) => !u.includes("helius")));
  assert.deepEqual(urls, ["https://solana-devnet.g.alchemy.com/v2/a", "https://api.devnet.solana.com"]);
});

test("PAPER_RPC_URL is the only place for devnet when set", () => {
  process.env.PAPER_RPC_URL = "http://127.0.0.1:8899";
  process.env.ALCHEMY_API_KEY = "a";
  assert.deepEqual(solanaEndpoints("devnet"), ["http://127.0.0.1:8899"]);
});

test("mainnet asks Alchemy before Helius, and the public endpoint last", () => {
  process.env.HELIUS_API_KEY = "h";
  process.env.ALCHEMY_API_KEY = "a";
  assert.deepEqual(solanaEndpoints("mainnet"), ["https://solana-mainnet.g.alchemy.com/v2/a", "https://mainnet.helius-rpc.com/?api-key=h", "https://api.mainnet-beta.solana.com"]);
});

test("a busy place is passed over for the next one", async () => {
  process.env.ALCHEMY_API_KEY = "a";
  const asked: string[] = [];
  globalThis.fetch = (async (url: string) => {
    asked.push(url);
    if (url.includes("alchemy")) return new Response("max usage reached", { status: 429 });
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: { value: 5 } }), { status: 200 });
  }) as typeof fetch;
  assert.deepEqual(await solanaRpc("mainnet", "getBalance", ["w"]), { value: 5 });
  assert.equal(asked.length, 2);
});

/** A fetch that answers the plain newest-signature read with `newest`, and counts calls to Helius's history API. */
function fakeChain(newest: string) {
  const calls = { history: 0 };
  globalThis.fetch = (async (url: string) => {
    if (url.includes("api.helius.xyz")) {
      calls.history++;
      return new Response("[]", { status: 200 });
    }
    return new Response(JSON.stringify({ jsonrpc: "2.0", id: 1, result: [{ signature: newest }] }), { status: 200 });
  }) as typeof fetch;
  return calls;
}

test("a check with nothing new skips Helius's history read", async () => {
  const calls = fakeChain("sigA");
  const r = await solanaAdapter("k").history("vines1vzrYbzLMRdu58ou5XTby4qAqVRLmqo36NKPTg", { untilSignature: "sigA" });
  assert.equal(calls.history, 0);
  assert.equal(r.count, 0);
  assert.equal(r.newestSig, null);
});

test("a new transaction is read, and the same one is not read again", async () => {
  const calls = fakeChain("sigB");
  const adapter = solanaAdapter("k");
  await adapter.history("7EYnhQoR9YM3N7UoaKRoA44Uy8JeaZV3qyouov87awMs", { untilSignature: "sigA" });
  assert.equal(calls.history, 1);
  // The history read found nothing to keep (a failed transaction, say), so the stored newest is still sigA: the next check does not pay for it again.
  await adapter.history("7EYnhQoR9YM3N7UoaKRoA44Uy8JeaZV3qyouov87awMs", { untilSignature: "sigA" });
  assert.equal(calls.history, 1);
});

test("the first read of a wallet always goes to Helius", async () => {
  const calls = fakeChain("sigA");
  await solanaAdapter("k").history("9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM", {});
  assert.equal(calls.history, 1);
});

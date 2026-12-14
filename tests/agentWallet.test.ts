import { test } from "node:test";
import assert from "node:assert/strict";
import { getBase58Encoder } from "@solana/kit";
import { PGlite } from "@electric-sql/pglite";
import { notAsked } from "../src/lib/agentWallet/intent.ts";
import { walletChat } from "../src/lib/agentWallet/chat.ts";
import { createMemoryAgentWalletStore, createSqlAgentWalletStore, type AgentWalletStore } from "../src/lib/agentWallet/store.ts";
import { createMemoryAccountStore } from "../src/lib/accounts/store.ts";
import { createMemoryJournalStore } from "../src/lib/journal/store.ts";
import { Refused, tradeSpot, USDC, withdraw, type AgentWalletDeps } from "../src/lib/server/agentWallet.ts";

const BONK = "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263";
const HOT = "So11111111111111111111111111111111111111112";
const WALLET = "GKDTXWapoUZ3jzaxLqHA7js5fDxmJ75H922qUbrYJXt8";
const MINE = "4Nd1mBQtrMJVYVfKf2PJy9NZUZdTAsp7D4xWLs4gDB4T";
const OTHER = "7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU";

test("a trade needs the coin and the amount in the person's own words", () => {
  const buy = { side: "buy" as const, mint: BONK, symbol: "Bonk", name: "Bonk", usd: 5 };
  assert.equal(notAsked(["Hi cotrader buy $5 of BONK"], buy), null);
  assert.equal(notAsked(["buy bonk for 5 dollars"], buy), null);
  assert.equal(notAsked(["buy some bonk", "$5"], buy), null);
  assert.equal(notAsked(["帮我买5美元BONK"], buy), null);
  assert.ok(notAsked(["what do you think of BONK?"], buy));
  assert.ok(notAsked(["buy $5 of WIF"], buy));
  assert.ok(notAsked(["buy $3 of BONK"], buy));
  assert.ok(notAsked(["buy $5 of BONK", "what's the latest news on the market today?"], buy), "an old order is not asked for again by a later question");
  const sell = { side: "sell" as const, mint: BONK, symbol: "Bonk" };
  assert.equal(notAsked(["sell all my BONK"], sell), null);
  assert.equal(notAsked(["sell half my bonk"], { ...sell, percent: 50 }), null);
  assert.ok(notAsked(["sell my bonk"], { ...sell, percent: 25 }));
  assert.ok(notAsked(["how is my bonk doing?"], sell));
});

async function slots(store: AgentWalletStore) {
  const at = Date.now();
  const buy = (usd: number, when = at) => store.reserve({ accountId: "acc", agentId: "bot", at: when, kind: "buy", mint: BONK, symbol: "Bonk", usd }, 20);
  const first = await buy(15);
  assert.equal(first.ok, true);
  assert.deepEqual(await buy(1), { ok: false, why: "busy" });
  if (first.ok) await store.finish(first.id, { status: "done", tokens: 3, signature: "sig" });
  assert.deepEqual(await buy(6), { ok: false, why: "day" });
  const second = await buy(5);
  assert.equal(second.ok, true);
  if (second.ok) await store.finish(second.id, { status: "failed", error: "no route" });
  assert.equal(await store.spentToday("bot", at), 15, "a failed buy does not count");
  assert.equal((await buy(5)).ok, true);
  assert.equal((await buy(1, at + 200_000)).ok, false, "a trade cut off half way still counts");
  assert.equal(await store.spentToday("bot", at + 200_000), 20);
}

test("one trade at a time, within the day's limit (memory)", () => slots(createMemoryAgentWalletStore()));

test("one trade at a time, within the day's limit (SQL)", async () => {
  const db = new PGlite();
  const query = async (sql: string, params: unknown[] = []) => (await db.query(sql, params)).rows as Record<string, unknown>[];
  const store = createSqlAgentWalletStore(query);
  await store.create({ accountId: "acc", agentId: "bot", walletId: "w", address: WALLET, maxOrderUsd: 10, maxDayUsd: 20, stopped: false, createdAt: Date.now() }).catch(async () => {
    await query(`INSERT INTO accounts (id, wallet) VALUES ('acc', 'x')`);
    await store.create({ accountId: "acc", agentId: "bot", walletId: "w", address: WALLET, maxOrderUsd: 10, maxDayUsd: 20, stopped: false, createdAt: Date.now() });
  });
  await store.update("acc", "bot", { stopped: true });
  assert.deepEqual([(await store.get("acc", "bot"))?.stopped, (await store.get("acc", "bot"))?.maxOrderUsd], [true, 10]);
  await slots(store);
  await db.close();
});

/** A world where Solana holds 50 USDC and 0.02 SOL, Jupiter quotes anything, and everything sent confirms. */
async function world(over: Partial<AgentWalletDeps> = {}) {
  const sent: string[] = [];
  const drain = { to: 45, owner: WALLET };
  const le = (n: bigint) => { const b = Buffer.alloc(8); b.writeBigUInt64LE(n); return b; };
  const signed = Buffer.concat([Buffer.from([1]), Buffer.alloc(64, 7), Buffer.from("message")]).toString("base64");
  const agentWallets = createMemoryAgentWalletStore();
  const journal = createMemoryJournalStore();
  const accounts = createMemoryAccountStore();
  accounts.didOf = async () => "did:privy:me";
  await agentWallets.create({ accountId: "acc", agentId: "bot", walletId: "w", address: WALLET, maxOrderUsd: 10, maxDayUsd: 20, stopped: false, createdAt: 0 });
  const token = (mint: string, ui: number) => ({ account: { data: { parsed: { info: { mint, tokenAmount: { amount: String(ui * 1e6), decimals: 6, uiAmount: ui } } } } } });
  const deps: AgentWalletDeps = {
    stores: { agentWallets, journal, accounts } as unknown as AgentWalletDeps["stores"],
    createWallet: async () => ({ id: "w", address: WALLET }),
    ownWallets: async () => [MINE],
    sign: async () => signed,
    rpc: async <T>(method: string, params: unknown[]) => {
      if (method === "getBalance") return { value: 20_000_000 } as T;
      const raw = (mint: string, ui: number, owner = WALLET) => Buffer.concat([getBase58Encoder().encode(mint) as unknown as Buffer, getBase58Encoder().encode(owner) as unknown as Buffer, le(BigInt(ui * 1e6)), Buffer.alloc(93)]).toString("base64");
      if (method === "getTokenAccountsByOwner" && (params[2] as { encoding: string }).encoding === "base64") return { value: (params[1] as { programId: string }).programId.startsWith("Tokenkeg") ? [{ pubkey: MINE, account: { data: [raw(USDC, 50), "base64"] } }] : [] } as T;
      if (method === "simulateTransaction") return { value: { err: null, accounts: [{ lamports: 19_000_000, owner: "11111111111111111111111111111111", data: ["", "base64"] }, { lamports: 1, owner: "Tokenkeg", data: [raw(USDC, drain.to, drain.owner), "base64"] }] } } as T;
      if (method === "getTokenAccountsByOwner") return { value: (params[1] as { programId: string }).programId.startsWith("Tokenkeg") ? [token(USDC, 50)] : [] } as T;
      if (method === "sendTransaction") return void sent.push(String(params[0])) as T;
      if (method === "getSignatureStatuses") return { value: [{ err: null, confirmationStatus: "confirmed" }] } as T;
      if (method === "getTransaction") return { meta: { fee: 105_000, preTokenBalances: [], postTokenBalances: [{ mint: BONK, owner: WALLET, uiTokenAmount: { uiAmount: 1234 } }] } } as T;
      return { value: { blockhash: "11111111111111111111111111111111", lastValidBlockHeight: 1 } } as T;
    },
    fetch: (async (url: string | URL) => new Response(JSON.stringify(String(url).includes("/quote") ? { outAmount: "1000000", priceImpactPct: "0.001", routePlan: [{}] } : { swapTransaction: "AAAA" }))) as typeof fetch,
    dangerous: async (mint) => mint === HOT,
    now: Date.now,
    wait: async () => {},
    ...over,
  };
  return { deps, sent, journal, agentWallets, drain };
}
const ask = { accountId: "acc", agentId: "bot", side: "buy" as const, mint: BONK, symbol: "Bonk", asked: "buy $5 of bonk" };

test("a buy is signed, sent, recorded with its fee and written in the journal", async () => {
  const { deps, sent, journal, agentWallets } = await world();
  const done = await tradeSpot({ ...ask, usd: 5 }, deps);
  assert.deepEqual([done.tokens, done.feeSol, done.confirmed, sent.length], [1234, 0.000105, true, 1]);
  assert.equal((await agentWallets.list("acc", "bot", 5))[0].status, "done");
  const [entry] = await journal.list("acc");
  assert.equal(entry.status, "taken");
  assert.match(entry.summary, /Bought \$5\.00 of Bonk with real USDC \(network fee 0\.000105 SOL/);
});

test("a swap that would take more than was asked, or a token account with it, is not signed", async () => {
  const more = await world();
  more.drain.to = 0;
  await assert.rejects(tradeSpot({ ...ask, usd: 5 }, more.deps), /take more than was asked/);
  const taken = await world();
  taken.drain.owner = OTHER;
  await assert.rejects(tradeSpot({ ...ask, usd: 5 }, taken.deps), /hand over control/);
  assert.equal(more.sent.length + taken.sent.length, 0);
});

test("limits, the stop switch and unsafe coins refuse before anything is signed", async () => {
  const { deps, sent, agentWallets } = await world({ sign: async () => assert.fail("nothing should be signed") });
  await assert.rejects(tradeSpot({ ...ask, usd: 11 }, deps), /\$10 an order/);
  await assert.rejects(tradeSpot({ ...ask, mint: HOT.replace(/2$/, "3"), usd: 5 }, { ...deps, dangerous: async () => true }), /frozen or taken/);
  await agentWallets.update("acc", "bot", { stopped: true });
  await assert.rejects(tradeSpot({ ...ask, usd: 5 }, deps), /stopped/);
  assert.equal(sent.length, 0);
});

test("a send that may have left is counted against the day, one Solana refused is not", async () => {
  const lost = await world();
  const rpc = lost.deps.rpc;
  lost.deps.rpc = async <T>(method: string, params: unknown[]) => {
    if (method === "sendTransaction") throw new Error("Solana couldn't be reached.");
    if (method === "getSignatureStatuses") return { value: [null] } as T;
    return rpc<T>(method, params);
  };
  let clock = 0;
  lost.deps.now = () => (clock += 3_000);
  const done = await tradeSpot({ ...ask, usd: 5 }, lost.deps);
  assert.equal(done.confirmed, false);
  assert.equal((await lost.agentWallets.list("acc", "bot", 1))[0].status, "sent");

  const refused = await world();
  const solana = refused.deps.rpc;
  refused.deps.rpc = async <T>(method: string, params: unknown[]) => {
    if (method === "sendTransaction") throw new Refused("insufficient funds");
    return solana<T>(method, params);
  };
  await assert.rejects(tradeSpot({ ...ask, usd: 5 }, refused.deps), /refused/);
  assert.equal(await refused.agentWallets.spentToday("bot", Date.now()), 0);
});

test("the chat makes one trade a reply, and only one the person asked for", async () => {
  const { deps, sent } = await world();
  const search = async () => [{ chainId: "solana", baseToken: { address: BONK, symbol: "Bonk", name: "Bonk" }, liquidity: { usd: 900_000 } }];
  const wallet = (await deps.stores.agentWallets.get("acc", "bot"))!;
  const quiet = walletChat(wallet, ["how is the market?"], deps, search);
  assert.match(JSON.stringify(await quiet.trade({ side: "buy", token: "BONK", usd: 5 })), /Not done/);
  assert.equal(sent.length, 0);
  const asked = walletChat(wallet, ["buy $5 of BONK"], deps, search);
  await asked.trade({ side: "buy", token: "BONK", usd: 5 });
  assert.match(JSON.stringify(await asked.trade({ side: "buy", token: "BONK", usd: 5 })), /Only one real trade/);
  assert.equal(sent.length, 1);
});

test("money is withdrawn only to the person's own wallet", async () => {
  const { deps, sent } = await world();
  await assert.rejects(withdraw("acc", "bot", "usdc", OTHER, deps), /your own wallet/);
  await assert.rejects(withdraw("acc", "bot", "usdc", WALLET, { ...deps, ownWallets: async () => [WALLET] }), /your own wallet/);
  assert.equal(sent.length, 0);
  assert.equal((await withdraw("acc", "bot", "usdc", MINE, deps)).amount, 50);
  assert.equal((await withdraw("acc", "bot", "sol", MINE, deps)).amount, 0.015);
  assert.equal(sent.length, 2);
});

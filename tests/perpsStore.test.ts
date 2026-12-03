import assert from "node:assert/strict";
import { test } from "node:test";
import { createSqlAccountStore } from "../src/lib/accounts/store.ts";
import { byName, type PerpMarket } from "../src/lib/perps/markets.ts";
import { newAccount, PAPER_PERPS_START } from "../src/lib/perps/paper.ts";
import { createMemoryPaperPerpsStore, createSqlPaperPerpsStore, type PaperPerpsStore } from "../src/lib/perps/store.ts";
import { applyAction, parseAction } from "../src/lib/server/paperPerps.ts";
import { memoryPostgres } from "./helpers/pg.ts";

const T0 = 1_800_000_000;
const btc: PerpMarket = { name: "BTC", symbol: "BTC", dex: "", szDecimals: 3, maxLeverage: 50, markPx: 100, oraclePx: 100, midPx: 100, buyPx: 100, sellPx: 100, fundingHourly: 0, prevDayPx: 100, dayVolumeUsd: 0, openInterestUsd: 0 };
const markets = byName([btc]);

/** Opens a long through the store, the way the route does. */
const open = (s: PaperPerpsStore, id: string) =>
  s.update(id, T0, (acc) => {
    const r = applyAction(acc, { action: "open", market: "BTC", side: "long", margin: 100, leverage: 10 }, markets, T0);
    return r.ok ? { account: r.value, result: true } : null;
  });

async function suite(make: () => Promise<{ store: PaperPerpsStore; accountId: (n: number) => Promise<string>; done: () => Promise<void> }>) {
  const { store, accountId, done } = await make();
  try {
    const a = await accountId(1);
    const b = await accountId(2);
    assert.equal((await store.get(a, T0)).balance, PAPER_PERPS_START); // a new account before anything is stored
    assert.deepEqual(await store.withOpenPositions(10), []);
    await open(store, a);
    assert.equal((await store.get(a, T0)).positions.length, 1);
    assert.equal((await store.get(b, T0)).positions.length, 0); // one account's positions are its own
    assert.deepEqual(await store.withOpenPositions(10), [a]);
    // A change that returns nothing stores nothing.
    assert.equal((await store.update(b, T0, () => null)).result, null);
    assert.deepEqual(await store.withOpenPositions(10), [a]);
    // Two orders at once: both land, one after the other, neither overwrites the other.
    await Promise.all([
      store.update(a, T0, (acc) => ({ account: { ...acc, balance: acc.balance - 1 }, result: 1 })),
      store.update(a, T0, (acc) => ({ account: { ...acc, balance: acc.balance - 2 }, result: 2 })),
    ]);
    const after = await store.get(a, T0);
    assert.ok(Math.abs(after.balance - (PAPER_PERPS_START - 100 - 1000 * 0.00045 - 3)) < 1e-6);
    // Reset closes everything, and the account no longer needs settling.
    await store.update(a, T0, (acc) => {
      const r = applyAction(acc, { action: "reset" }, markets, T0);
      return r.ok ? { account: r.value, result: true } : null;
    });
    assert.deepEqual(await store.withOpenPositions(10), []);
  } finally {
    await done();
  }
}

test("the memory store keeps each account's paper perps apart and applies racing changes one after the other", async () => {
  await suite(async () => ({ store: createMemoryPaperPerpsStore(), accountId: async (n) => `acc${n}`, done: async () => {} }));
});

test("the SQL store does the same on a real Postgres engine, with a version so racing changes are worked out again", async () => {
  await suite(async () => {
    const pg = memoryPostgres();
    const accounts = createSqlAccountStore(pg.query);
    const wallets = ["7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU", "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM"];
    return { store: createSqlPaperPerpsStore(pg.query), accountId: async (n) => (await accounts.upsertByWallet(wallets[n - 1])).id, done: pg.close };
  });
});

test("a stored account that can't be read is started again rather than breaking the screen", async () => {
  const pg = memoryPostgres();
  try {
    const id = (await createSqlAccountStore(pg.query).upsertByWallet("7xKXtg2CW87d97TXJSDpbD5jBkheTqA83TZRuJosgAsU")).id;
    const store = createSqlPaperPerpsStore(pg.query);
    await open(store, id);
    await pg.query(`UPDATE paper_perps SET state = 'not json' WHERE account_id = $1`, [id]);
    assert.deepEqual(await store.get(id, T0), newAccount(T0));
  } finally {
    await pg.close();
  }
});

test("only a complete action is read from what the page sent", () => {
  assert.deepEqual(parseAction({ action: "open", market: "BTC", side: "long", margin: 50, leverage: 5, stopPx: 90 }), { action: "open", market: "BTC", side: "long", margin: 50, leverage: 5, stopPx: 90, trims: undefined });
  assert.equal(parseAction({ action: "open", market: "BTC", side: "up", margin: 50, leverage: 5 }), null);
  assert.equal(parseAction({ action: "open", market: "BTC", side: "long", margin: "50", leverage: 5 }), null);
  assert.deepEqual(parseAction({ action: "close", id: "p1", fraction: 0.5 }), { action: "close", id: "p1", fraction: 0.5 });
  assert.equal(parseAction({ action: "close", id: "p1" }), null);
  assert.deepEqual(parseAction({ action: "exits", id: "p1", stopPx: null }), { action: "exits", id: "p1", stopPx: null, trims: undefined });
  assert.deepEqual(parseAction({ action: "reset" }), { action: "reset" });
  assert.equal(parseAction({ action: "withdraw" }), null);
  assert.equal(parseAction(null), null);
});

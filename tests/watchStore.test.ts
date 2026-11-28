import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createMemoryAccountStore, createSqlAccountStore } from "../src/lib/accounts/store.ts";
import type { Alert } from "../src/lib/cotrader/rules.ts";
import { parseRules, DEFAULT_RULES } from "../src/lib/watch/rules.ts";
import { createMemoryWatchStore, createSqlWatchStore, MAX_WATCHES, type WatchStore } from "../src/lib/watch/store.ts";
import { memoryPostgres } from "./helpers/pg.ts";

const W1 = "Wallet11111111111111111111111111111111111111";
const alert = (key: string, at = 100): Alert => ({ key, kind: "stop", mint: "M", severity: "alert", title: `T ${key}`, body: "B", at });

/** The store's rules, as tests that both versions have to pass. */
function suite(label: string, make: () => Promise<{ store: WatchStore; newAccount: () => Promise<string> }>) {
  test(`${label}: a watch starts with the rules given, no state and empty memory, and an account watches a wallet once`, async () => {
    const { store, newAccount } = await make();
    const a = await newAccount();
    const added = await store.add(a, "solana", W1, DEFAULT_RULES, "SOL");
    assert.ok(added.ok);
    assert.deepEqual(added.ok && added.watch.rules, DEFAULT_RULES);
    assert.equal(added.ok && added.watch.imported, false);
    assert.equal(added.ok && added.watch.state, null);
    assert.deepEqual(added.ok && added.watch.memory, { positions: {}, day: null });
    assert.deepEqual(await store.add(a, "solana", W1, DEFAULT_RULES, "SOL"), { ok: false, reason: "exists" });
    assert.equal((await store.list(a)).length, 1);
  });

  test(`${label}: an account watches at most ${MAX_WATCHES} wallets`, async () => {
    const { store, newAccount } = await make();
    const a = await newAccount();
    for (let i = 0; i < MAX_WATCHES; i++) assert.ok((await store.add(a, "solana", `${W1}${i}`, {}, "SOL")).ok);
    assert.deepEqual(await store.add(a, "solana", `${W1}extra`, {}, "SOL"), { ok: false, reason: "limit" });
    // Another account is not held back by this one.
    assert.ok((await store.add(await newAccount(), "solana", W1, {}, "SOL")).ok);
  });

  test(`${label}: an update changes only what it names, and what was stored comes back whole`, async () => {
    const { store, newAccount } = await make();
    const a = await newAccount();
    const added = await store.add(a, "solana", W1, { stopAlertPct: 30 }, "SOL");
    assert.ok(added.ok);
    const id = added.ok ? added.watch.id : "";
    const state = { trades: [{ side: "buy" as const, mint: "M", tokens: 10, amount: 1, time: 5, signature: "s1" }], receives: [], newestSig: "s1", checkedAt: 99 };
    await store.update(a, id, { imported: true, state, resultToday: 1.5, view: [{ mint: "M", tokens: 10, cost: 1, openedAt: 5, free: false, value: 2, gainPct: 100 }] });
    await store.update(a, id, { rules: { stopAlertPct: 50, trims: [{ atGainPct: 100, sellPct: 50 }] }, memory: { positions: { M: { peakValue: 2, fired: ["M:opened"] } }, day: { day: "2026-11-25", fired: [] } } });
    const got = await store.get(a, id);
    assert.deepEqual(got?.state, state);
    assert.equal(got?.resultToday, 1.5);
    assert.equal(got?.view[0].gainPct, 100);
    assert.deepEqual(got?.rules, { stopAlertPct: 50, trims: [{ atGainPct: 100, sellPct: 50 }] });
    assert.deepEqual(got?.memory.positions.M.fired, ["M:opened"]);
    assert.equal(got?.wallet, W1);
    assert.equal(got?.imported, true);
  });

  test(`${label}: one account can never read or change another's watch`, async () => {
    const { store, newAccount } = await make();
    const [a, b] = [await newAccount(), await newAccount()];
    const added = await store.add(a, "solana", W1, { stopAlertPct: 30 }, "SOL");
    const id = added.ok ? added.watch.id : "";
    assert.equal(await store.get(b, id), null);
    await store.update(b, id, { rules: { stopAlertPct: 99 } });
    assert.deepEqual((await store.get(a, id))?.rules, { stopAlertPct: 30 });
    assert.equal(await store.remove(b, id), false);
    assert.equal((await store.list(b)).length, 0);
    assert.equal((await store.list(a)).length, 1);
  });

  test(`${label}: the same alert is stored once, new ones are returned, and the newest come first`, async () => {
    const { store, newAccount } = await make();
    const a = await newAccount();
    const added = await store.add(a, "solana", W1, {}, "SOL");
    const id = added.ok ? added.watch.id : "";
    const first = await store.addAlerts(a, id, [alert("k1"), alert("k2")]);
    assert.deepEqual(first.map((x) => x.key), ["k1", "k2"]);
    const second = await store.addAlerts(a, id, [alert("k2"), alert("k3")]);
    assert.deepEqual(second.map((x) => x.key), ["k3"]);
    const list = await store.listAlerts(a, 10);
    assert.deepEqual(list.map((x) => x.key), ["k3", "k2", "k1"]);
    assert.equal(list[0].read, false);
    assert.equal(list[0].mint, "M");
    assert.equal((await store.listAlerts(a, 2)).length, 2);
  });

  test(`${label}: alerts are kept apart by account, and stopping a watch forgets its alerts`, async () => {
    const { store, newAccount } = await make();
    const [a, b] = [await newAccount(), await newAccount()];
    const wa = await store.add(a, "solana", W1, {}, "SOL");
    const wb = await store.add(b, "solana", W1, {}, "SOL");
    await store.addAlerts(a, wa.ok ? wa.watch.id : "", [alert("same-key")]);
    await store.addAlerts(b, wb.ok ? wb.watch.id : "", [alert("same-key")]); // another account's alert with the same key is its own
    assert.equal((await store.listAlerts(a, 10)).length, 1);
    assert.equal((await store.listAlerts(b, 10)).length, 1);
    assert.equal(await store.remove(a, wa.ok ? wa.watch.id : ""), true);
    assert.equal((await store.listAlerts(a, 10)).length, 0);
    assert.equal((await store.listAlerts(b, 10)).length, 1);
    assert.equal(await store.remove(a, "watch_gone"), false);
  });
}

let n = 0;
const memoryAccounts = createMemoryAccountStore();
suite("memory", async () => ({ store: createMemoryWatchStore(), newAccount: async () => (await memoryAccounts.upsertByWallet(`w_${++n}`)).id }));

const pg = memoryPostgres();
after(() => pg.close());
const sqlAccounts = createSqlAccountStore(pg.query);
const sqlStore = createSqlWatchStore(pg.query);
suite("postgres", async () => ({ store: sqlStore, newAccount: async () => (await sqlAccounts.upsertByWallet(`pw_${++n}`)).id }));

test("rules from a form keep only what is valid, in order, and an unusable input gives no rules", () => {
  assert.deepEqual(parseRules({ stopAlertPct: 30, giveBackPct: 50, dailyTarget: 2, dailyMaxLoss: 1, trims: [{ atGainPct: 200, sellPct: 25 }, { atGainPct: 100, sellPct: 50 }] }), {
    stopAlertPct: 30,
    giveBackPct: 50,
    dailyTarget: 2,
    dailyMaxLoss: 1,
    trims: [{ atGainPct: 100, sellPct: 50 }, { atGainPct: 200, sellPct: 25 }],
  });
  assert.deepEqual(parseRules({ stopAlertPct: 0, giveBackPct: 101, dailyTarget: -1, dailyMaxLoss: "5", trims: [{ atGainPct: 100, sellPct: 0 }, { atGainPct: 100, sellPct: 40 }, { atGainPct: 100, sellPct: 50 }, "x", null] }), { trims: [{ atGainPct: 100, sellPct: 40 }] });
  assert.deepEqual(parseRules(null), {});
  assert.deepEqual(parseRules("nonsense"), {});
  assert.equal(parseRules({ trims: Array.from({ length: 20 }, (_, i) => ({ atGainPct: i + 1, sellPct: 10 })) }).trims?.length, 5);
});

/** The lookups across all accounts, which the scheduler and the webhook use: both versions have to agree. */
function crossAccountSuite(label: string, make: () => Promise<{ store: WatchStore; newAccount: () => Promise<string> }>) {
  test(`${label}: due watches are the never-checked and the longest-ago checked, oldest first, up to the limit`, async () => {
    const { store, newAccount } = await make();
    const [a, b] = [await newAccount(), await newAccount()];
    const never = await store.add(a, "solana", "CrossNever1111111111111111111111111111111111", {}, "SOL");
    const old = await store.add(a, "solana", "CrossOld111111111111111111111111111111111111", {}, "SOL");
    const fresh = await store.add(b, "solana", "CrossFresh1111111111111111111111111111111111", {}, "SOL");
    const state = (checkedAt: number) => ({ trades: [], receives: [], newestSig: null, checkedAt });
    if (old.ok) await store.update(a, old.watch.id, { state: state(1000) });
    if (fresh.ok) await store.update(b, fresh.watch.id, { state: state(5000) });
    const due = await store.due(3000, 100000);
    const ids = due.map((w) => w.id);
    assert.ok(never.ok && old.ok && fresh.ok);
    // The never-checked first, then the one checked at 1000; the one checked at 5000 is not due. (Other tests' watches may be due too, so look only at these.)
    const mine = ids.filter((id) => [never.watch.id, old.watch.id, fresh.watch.id].includes(id));
    assert.deepEqual(mine, [never.watch.id, old.watch.id]);
    assert.ok((await store.due(3000, 1)).length <= 1);
  });

  test(`${label}: watches are found by wallet across accounts, and each wallet is listed once`, async () => {
    const { store, newAccount } = await make();
    const [a, b] = [await newAccount(), await newAccount()];
    const shared = "CrossShared11111111111111111111111111111111";
    await store.add(a, "solana", shared, {}, "SOL");
    await store.add(b, "solana", shared, {}, "SOL");
    const found = await store.byChainWallets("solana", [shared, "CrossNobody111111111111111111111111111111"]);
    assert.deepEqual(found.map((w) => w.accountId).sort(), [a, b].sort());
    assert.deepEqual(await store.byChainWallets("solana", []), []);
    assert.equal((await store.walletsOn("solana")).filter((w) => w === shared).length, 1);
  });
}

crossAccountSuite("memory", async () => ({ store: createMemoryWatchStore(), newAccount: async () => (await memoryAccounts.upsertByWallet(`cw_${++n}`)).id }));
crossAccountSuite("postgres", async () => ({ store: sqlStore, newAccount: async () => (await sqlAccounts.upsertByWallet(`cpw_${++n}`)).id }));

import { cleanWalletName, walletLabel } from "../src/lib/watch/name.ts";

test("a wallet starts unnamed and a name sticks, trimmed and cut", () => {
  assert.equal(cleanWalletName("  Main   wallet \n"), "Main wallet");
  assert.equal(cleanWalletName("x".repeat(80)).length, 40);
  assert.equal(cleanWalletName("   "), "");
  assert.equal(walletLabel({ name: "Main", wallet: "5V9z1111111111111111111111111111111111QXNL" }), "Main");
  assert.match(walletLabel({ name: "", wallet: "5V9z1111111111111111111111111111111111QXNL" }), /5V9z/);
});

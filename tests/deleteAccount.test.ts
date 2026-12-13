import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createMemoryAccountStore, createSqlAccountStore } from "../src/lib/accounts/store.ts";
import { deletePrivyUser } from "../src/lib/privy/server.ts";
import { createSqlJournalStore } from "../src/lib/journal/store.ts";
import { createSqlPushStore } from "../src/lib/push/store.ts";
import { createSqlTradingKeyStore, tradingKeyId } from "../src/lib/perps/agents.ts";
import { createSqlWatchStore } from "../src/lib/watch/store.ts";
import { memoryPostgres } from "./helpers/pg.ts";

const pg = memoryPostgres();
after(() => pg.close());

test("deleting an account removes everything kept for it and nothing of anyone else's, and the wallet can sign up again", async () => {
  const accounts = createSqlAccountStore(pg.query);
  const watches = createSqlWatchStore(pg.query);
  const push = createSqlPushStore(pg.query);
  const keys = createSqlTradingKeyStore(pg.query);
  const mine = await accounts.upsertByWallet("WalletMine1111111111111111111111111111111111");
  const other = await accounts.upsertByWallet("WalletOther111111111111111111111111111111111");
  await accounts.resolveOrClaimDid(mine.wallet, { did: "did:privy:mine", provider: "google" });
  for (const a of [mine, other]) {
    const added = await watches.add(a.id, "solana", "Watched11111111111111111111111111111111111", {}, "SOL");
    assert.ok(added.ok);
    await watches.addAlerts(a.id, added.ok ? added.watch.id : "", [{ key: "k", kind: "stop", mint: "M", severity: "alert", title: "T", body: "B", at: 100 }]);
    await push.add(a.id, { endpoint: `https://push.example/${a.id}`, p256dh: "p", auth: "a" });
    await keys.put(tradingKeyId(a.id, "0xAbC"), { address: "0xabc", sealed: "sealed" });
    await createSqlJournalStore(pg.query).add([{ accountId: a.id, agentId: "agent", kind: "perp", subject: "BTC", chain: null, symbol: "BTC", direction: 1, action: "open", summary: "Long BTC", sizeUsd: 10, leverage: 2, reason: "r", key: "k", informed: false, looked: [], createdAt: 1_000 }]);
  }
  assert.equal(await accounts.didOf(mine.id), "did:privy:mine");
  assert.equal(await accounts.didOf(other.id), null);
  await accounts.deleteAccount(mine.id);
  const count = async (table: string, id: string) => Number((await pg.query(`SELECT count(*)::int AS n FROM ${table} WHERE account_id = $1`, [id]))[0].n);
  for (const table of ["watched_wallets", "alerts", "push_subscriptions", "identities", "journal_entries"]) {
    assert.equal(await count(table, mine.id), 0, table);
    if (table !== "identities") assert.equal(await count(table, other.id), 1, `${table} of the other account`);
  }
  assert.equal(await keys.get(tradingKeyId(mine.id, "0xAbC")), null);
  assert.ok(await keys.get(tradingKeyId(other.id, "0xAbC")));
  assert.equal(await accounts.get(mine.id), null);
  assert.ok(await accounts.get(other.id));
  const again = await accounts.upsertByWallet(mine.wallet);
  assert.notEqual(again.id, mine.id);
  await accounts.deleteAccount(mine.id); // asking twice is harmless
});

test("in memory, deleting an account frees its wallet and its login", async () => {
  const accounts = createMemoryAccountStore();
  const a = await accounts.upsertByWallet("WalletMem1111111111111111111111111111111111111");
  await accounts.resolveOrClaimDid(a.wallet, { did: "did:privy:mem", provider: "email" });
  await accounts.deleteAccount(a.id);
  assert.equal(await accounts.get(a.id), null);
  assert.equal(await accounts.loginOf(a.id), null);
  const b = await accounts.upsertByWallet(a.wallet);
  assert.notEqual(b.id, a.id);
});

test("a Privy user is deleted, a user Privy no longer has counts as gone, and any other failure is reported", async () => {
  const seen: string[] = [];
  assert.equal(await deletePrivyUser("did:privy:a", async (id) => void seen.push(id)), "deleted");
  assert.deepEqual(seen, ["did:privy:a"]);
  assert.equal(await deletePrivyUser("did:privy:b", async () => Promise.reject(Object.assign(new Error("not found"), { status: 404 }))), "gone");
  assert.equal(await deletePrivyUser("did:privy:c", async () => Promise.reject(Object.assign(new Error("server"), { status: 500 }))), "failed");
  assert.equal(await deletePrivyUser("did:privy:d", async () => Promise.reject(new Error("network"))), "failed");
});

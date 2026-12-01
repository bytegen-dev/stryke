import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createMemoryAccountStore } from "../src/lib/accounts/store.ts";
import { createMemoryLedger } from "../src/lib/credits/ledger.ts";
import { createSqlLedger } from "../src/lib/credits/sqlLedger.ts";
import { ensureSchema } from "../src/lib/db/schema.ts";
import { createSqlAccountStore } from "../src/lib/accounts/store.ts";
import { ledgerSuite } from "./helpers/ledgerSuite.ts";
import { memoryPostgres } from "./helpers/pg.ts";

// The same rules, tested on both ledgers.
let n = 0;
ledgerSuite("memory", async () => ({ ledger: createMemoryLedger(), newAccount: async () => `acct_${++n}` }));

const pg = memoryPostgres();
after(() => pg.close());
const accounts = createSqlAccountStore(pg.query);
const sqlLedger = createSqlLedger(pg.query);
ledgerSuite("postgres", async () => ({ ledger: sqlLedger, newAccount: async () => (await accounts.upsertByWallet(`wallet_${++n}`)).id }));

test("memory: entries record who, how much, what and when, and are only added", async () => {
  let t = 1000;
  const l = createMemoryLedger(() => t++);
  await l.grant("a", 10, { reason: "monthly allowance" });
  await l.spend("a", 4, { reason: "call scorecard" });
  assert.deepEqual(l.entries.map((e) => [e.accountId, e.amount, e.kind, e.reason, e.at]), [["a", 10, "grant", "monthly allowance", 1000], ["a", -4, "spend", "call scorecard", 1001]]);
});

test("postgres: an account's balance always equals the sum of its entries", async () => {
  const a = (await accounts.upsertByWallet(`wallet_sum_${++n}`)).id;
  await sqlLedger.grant(a, 50, { reason: "start" });
  await sqlLedger.spend(a, 7, { reason: "x" });
  const h = await sqlLedger.hold(a, 20, { reason: "job" });
  if (h.ok) await sqlLedger.settle(h.holdId, 5);
  await sqlLedger.refund(a, 2, { reason: "failed" });
  const rows = await pg.query(`SELECT a.balance, COALESCE(SUM(e.amount), 0)::int AS total FROM accounts a LEFT JOIN credit_entries e ON e.account_id = a.id WHERE a.id = $1 GROUP BY a.id`, [a]);
  assert.equal(Number(rows[0].balance), Number(rows[0].total));
  assert.equal(await sqlLedger.balance(a), 50 - 7 - 5 + 2);
});

test("postgres: an unknown account is an error, not an empty balance to spend from", async () => {
  await ensureSchema(pg.query);
  assert.equal(await sqlLedger.balance("acct_nobody"), 0);
  await assert.rejects(sqlLedger.grant("acct_nobody", 5, { reason: "x" }), /unknown account/);
  await assert.rejects(sqlLedger.spend("acct_nobody", 5, { reason: "x" }), /unknown account/);
});

test("postgres: the database itself refuses a negative balance and entries that only look like a hold closing", async () => {
  const a = (await accounts.upsertByWallet(`wallet_guard_${++n}`)).id;
  await assert.rejects(pg.query(`UPDATE accounts SET balance = -1 WHERE id = $1`, [a]));
  await assert.rejects(pg.query(`INSERT INTO credit_entries (account_id, amount, kind, reason) VALUES ($1, 0, 'grant', 'nothing')`, [a]));
  await assert.rejects(pg.query(`INSERT INTO credit_entries (account_id, amount, kind, reason) VALUES ($1, 5, 'bonus', 'not a kind')`, [a]));
});

test("accounts: a wallet always gets the same account, even when asked many times at once", async () => {
  for (const store of [createMemoryAccountStore(), accounts]) {
    const wallet = `wallet_same_${++n}`;
    const got = await Promise.all(Array.from({ length: 5 }, () => store.upsertByWallet(wallet)));
    assert.equal(new Set(got.map((x) => x.id)).size, 1);
    assert.equal(got[0].plan, "free");
    assert.equal(got[0].email, null);
    assert.deepEqual((await store.get(got[0].id))?.wallet, wallet);
    assert.equal(await store.get("acct_missing"), null);
  }
});

test("accounts: a sign-in nonce works once, in memory and on Postgres", async () => {
  const future = Math.floor(Date.now() / 1000) + 300;
  for (const store of [createMemoryAccountStore(), accounts]) {
    const nonce = `nonce_${++n}`;
    assert.equal(await store.consumeNonce(nonce, future), true);
    assert.equal(await store.consumeNonce(nonce, future), false);
    assert.equal(await store.consumeNonce(`${nonce}_other`, future), true);
  }
});

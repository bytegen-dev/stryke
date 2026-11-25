import assert from "node:assert/strict";
import { after, test } from "node:test";
import { createMemoryAccountStore, createSqlAccountStore } from "../src/lib/accounts/store.ts";
import { createNotifier, fold, MAX_PER_BATCH, type Payload } from "../src/lib/push/notify.ts";
import { createMemoryPushStore, createSqlPushStore, type PushStore } from "../src/lib/push/store.ts";
import { memoryPostgres } from "./helpers/pg.ts";

const sub = (n: number) => ({ endpoint: `https://push.example/${n}`, p256dh: `p${n}`, auth: `a${n}` });
const note = (n: number): Payload => ({ title: `T${n}`, body: `B${n}`, tag: `k${n}` });

function suite(label: string, make: () => Promise<{ store: PushStore; newAccount: () => Promise<string> }>) {
  test(`${label}: subscriptions are kept per account, and the same browser saved again replaces itself`, async () => {
    const { store, newAccount } = await make();
    const [a, b] = [await newAccount(), await newAccount()];
    await store.add(a, sub(1));
    await store.add(a, sub(2));
    await store.add(b, sub(3));
    assert.deepEqual((await store.list(a)).map((s) => s.endpoint), [sub(1).endpoint, sub(2).endpoint]);
    // The same browser (endpoint) signs in as the other account: it moves, and the first account stops getting its messages.
    await store.add(b, { ...sub(1), auth: "new" });
    assert.deepEqual((await store.list(a)).map((s) => s.endpoint), [sub(2).endpoint]);
    assert.deepEqual((await store.list(b)).map((s) => s.auth).sort(), ["a3", "new"]);
  });

  test(`${label}: one account cannot remove another's subscription, and a gone endpoint is forgotten`, async () => {
    const { store, newAccount } = await make();
    const [a, b] = [await newAccount(), await newAccount()];
    await store.add(a, sub(10));
    assert.equal(await store.removeFor(b, sub(10).endpoint), false);
    assert.equal((await store.list(a)).length, 1);
    assert.equal(await store.removeFor(a, sub(10).endpoint), true);
    assert.equal(await store.removeFor(a, sub(10).endpoint), false);
    await store.add(a, sub(11));
    await store.removeEndpoint(sub(11).endpoint);
    assert.equal((await store.list(a)).length, 0);
  });
}

let n = 0;
const memAccounts = createMemoryAccountStore();
suite("memory", async () => ({ store: createMemoryPushStore(), newAccount: async () => (await memAccounts.upsertByWallet(`pm_${++n}`)).id }));
const pg = memoryPostgres();
after(() => pg.close());
const sqlAccounts = createSqlAccountStore(pg.query);
const sqlPush = createSqlPushStore(pg.query);
suite("postgres", async () => ({ store: sqlPush, newAccount: async () => (await sqlAccounts.upsertByWallet(`pp_${++n}`)).id }));

test("a batch of alerts is folded to at most three notifications, the last saying how many were left", () => {
  assert.deepEqual(fold([note(1), note(2)]), [note(1), note(2)]);
  const folded = fold([1, 2, 3, 4, 5].map(note));
  assert.equal(folded.length, MAX_PER_BATCH);
  assert.deepEqual(folded.slice(0, 2), [note(1), note(2)]);
  assert.equal(folded[2].title, "3 more alerts");
});

test("the notifier sends each message to each of the account's browsers, as JSON", async () => {
  const store = createMemoryPushStore();
  await store.add("a", sub(1));
  await store.add("a", sub(2));
  await store.add("other", sub(3));
  const got: [string, string][] = [];
  const result = await createNotifier(store, async (s, m) => void got.push([s.endpoint, m])).notify("a", [note(1)]);
  assert.deepEqual(result, { sent: 2, removed: 0 });
  assert.deepEqual(got.map((g) => g[0]).sort(), [sub(1).endpoint, sub(2).endpoint]);
  assert.deepEqual(JSON.parse(got[0][1]), note(1));
});

test("a browser the push service says is gone is forgotten, other errors are not, and nothing ever throws", async () => {
  const store = createMemoryPushStore();
  await store.add("a", sub(1)); // gone
  await store.add("a", sub(2)); // a passing error
  await store.add("a", sub(3)); // works
  const send = async (s: { endpoint: string }) => {
    if (s.endpoint === sub(1).endpoint) throw Object.assign(new Error("gone"), { statusCode: 410 });
    if (s.endpoint === sub(2).endpoint) throw Object.assign(new Error("busy"), { statusCode: 503 });
  };
  const result = await createNotifier(store, send).notify("a", [note(1), note(2)]);
  assert.deepEqual(result, { sent: 2, removed: 1 }); // sub 3 got both; sub 1 was dropped on its first; sub 2 failed quietly
  assert.deepEqual((await store.list("a")).map((s) => s.endpoint), [sub(2).endpoint, sub(3).endpoint]);
  assert.deepEqual(await createNotifier(store, send).notify("nobody", [note(1)]), { sent: 0, removed: 0 });
});

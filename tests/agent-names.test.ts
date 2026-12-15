import { test } from "node:test";
import assert from "node:assert/strict";
import { PGlite } from "@electric-sql/pglite";
import { createSqlAccountStore } from "../src/lib/accounts/store.ts";
import { createSqlAgentStore } from "../src/lib/agent/store.ts";
import { cleanProfile } from "../src/lib/agent/profile.ts";
import { ensureSchema } from "../src/lib/db/schema.ts";
import { isDuplicate, type Query } from "../src/lib/db/query.ts";

test("the database gives an account one CoTrader per name, however fast they are asked for, and copes with a pair made before", async () => {
  const db = new PGlite();
  const connect = (): Query => async (text, params = []) => (await db.query(text, params)).rows as never;
  const query = connect();
  const account = await createSqlAccountStore(query).upsertByWallet("So11111111111111111111111111111111111111112");
  const agents = createSqlAgentStore(query);
  const made = await Promise.allSettled([agents.create(account.id, cleanProfile({ name: "Ada" })), agents.create(account.id, cleanProfile({ name: "ada" }))]);
  assert.equal(made.filter((m) => m.status === "fulfilled").length, 1);
  assert.ok(made.some((m) => m.status === "rejected" && isDuplicate(m.reason)));

  // A database from before the rule, with two of one name: the newer is renamed and the rule goes on.
  await query("DROP INDEX agents_account_name_key");
  await agents.create(account.id, cleanProfile({ name: "Ada" }));
  await ensureSchema(connect());
  const names = (await agents.list(account.id)).map((a) => a.name);
  assert.equal(names.length, 2);
  assert.equal(new Set(names.map((n) => n.toLowerCase())).size, 2);
  await assert.rejects(agents.create(account.id, cleanProfile({ name: "Ada" })), isDuplicate);
  await db.close();
});

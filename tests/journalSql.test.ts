import { PGlite } from "@electric-sql/pglite";
import assert from "node:assert/strict";
import test from "node:test";
import { createSqlJournalStore } from "../src/lib/journal/store.ts";
import type { Query } from "../src/lib/db/query.ts";

test("the journal's due list takes a time in milliseconds on a real database", async () => {
  const db = new PGlite();
  const query = (async (text: string, params: unknown[]) => (await db.query(text, params)).rows) as Query;
  assert.deepEqual(await createSqlJournalStore(query).due(Date.now(), 10), []);
  await db.close();
});

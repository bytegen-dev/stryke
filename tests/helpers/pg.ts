import { PGlite } from "@electric-sql/pglite";
import type { Query, Row } from "../../src/lib/db/query.ts";

/** A real Postgres engine in memory (PGlite), behind the same `Query` shape the app uses on Neon, so the SQL under test is the SQL that runs. */
export function memoryPostgres(): { query: Query; close: () => Promise<void> } {
  const db = new PGlite();
  const query: Query = async (text, params = []) => (await db.query(text, params)).rows as Row[];
  return { query, close: () => db.close() };
}

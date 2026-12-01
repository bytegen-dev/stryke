import { connectDb } from "../db.ts";

/**
 * The one shape the stores talk to a database in: SQL text with $1, $2 placeholders and a list of values, answered with the rows. The app runs it on Neon; the tests
 * run the very same SQL on a real Postgres engine (PGlite) in memory, so what is tested is what runs.
 */
export type Row = Record<string, unknown>;
export type Query = (text: string, params?: unknown[]) => Promise<Row[]>;

/** The Neon database, or null when there is no DATABASE_URL (the app then keeps what it needs in memory). */
export function neonQuery(): Query | null {
  const sql = connectDb();
  if (!sql) return null;
  return async (text, params = []) => (await sql.query(text, params)) as Row[];
}

/** Whether an error is Postgres refusing a duplicate in a unique index (SQLSTATE 23505): the expected answer when two requests race for the same thing. */
export function isDuplicate(e: unknown): boolean {
  return (e as { code?: unknown } | null)?.code === "23505";
}

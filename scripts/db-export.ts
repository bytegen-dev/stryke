/**
 * Saves a copy of the whole database (every table in the public schema) to a folder on this computer, before a plan limit or a migration gets in the way. It only reads.
 *
 *   pnpm db:export                      (reads DATABASE_URL from .env)
 *   DATABASE_URL=postgres://... node --experimental-strip-types scripts/db-export.ts
 *
 * Writes `db-export/<time>/<table>.jsonl` (one row per line, as the database returned it), `schema.json` (each table's columns and types) and `summary.json` (row counts).
 * The folder holds real account data, wallet addresses and sealed keys: it is git-ignored, and it should be kept private.
 */
import { mkdirSync, writeFileSync, appendFileSync } from "node:fs";
import { connectDb } from "../src/lib/db.ts";

const sql = connectDb();
if (!sql) {
  console.error("DATABASE_URL isn't set. Use `pnpm db:export` (it reads .env) or set it in the command.");
  process.exit(1);
}
const q = async (text: string, params: unknown[] = []) => (await sql.query(text, params)) as Record<string, unknown>[];
const ident = (name: string) => `"${name.replace(/"/g, '""')}"`;
// bigint, Date and Buffer-like values written so the file reads back the same.
const replacer = (_: string, v: unknown) => (typeof v === "bigint" ? v.toString() : v);

const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const dir = `db-export/${stamp}`;
mkdirSync(dir, { recursive: true });

const tables = (await q("SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name")).map((r) => String(r.table_name));
const columns = await q("SELECT table_name, column_name, data_type, is_nullable FROM information_schema.columns WHERE table_schema = 'public' ORDER BY table_name, ordinal_position");
writeFileSync(`${dir}/schema.json`, JSON.stringify(columns, null, 2));

const PAGE = 2000;
const summary: Record<string, number> = {};
for (const table of tables) {
  const file = `${dir}/${table}.jsonl`;
  writeFileSync(file, "");
  let offset = 0;
  for (;;) {
    const rows = await q(`SELECT * FROM ${ident(table)} ORDER BY ctid LIMIT ${PAGE} OFFSET ${offset}`);
    if (rows.length === 0) break;
    appendFileSync(file, rows.map((r) => JSON.stringify(r, replacer)).join("\n") + "\n");
    offset += rows.length;
    if (rows.length < PAGE) break;
  }
  summary[table] = offset;
  console.log(`${table}: ${offset} rows`);
}
writeFileSync(`${dir}/summary.json`, JSON.stringify(summary, null, 2));
console.log(`\nSaved to ${dir}. It holds real data: keep it private.`);

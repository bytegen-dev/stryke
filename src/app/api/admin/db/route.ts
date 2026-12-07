import { NextResponse } from "next/server";
import { localQuery } from "@/lib/db/local.ts";
import { neonQuery } from "@/lib/db/query.ts";
import { isAdmin } from "@/lib/server/adminAuth.ts";

const NO_STORE = { "cache-control": "no-store" };
const PAGE = 25;
/** Columns that hold sealed keys or push secrets: shown as hidden, never sent. */
const HIDDEN = new Set(["value_enc", "sealed", "auth", "p256dh"]);
/** Cells longer than this are cut, so a picture or a long chat cannot fill the screen. */
const CELL = 160;

const clip = (v: unknown): unknown => {
  if (v === null || typeof v === "number" || typeof v === "boolean") return v;
  const text = typeof v === "bigint" ? v.toString() : typeof v === "string" ? v : v instanceof Date ? v.toISOString() : JSON.stringify(v);
  return text.length > CELL ? `${text.slice(0, CELL)}… (${text.length.toLocaleString("en")} characters)` : text;
};

/**
 * The database for the admin page to look at, read only: `GET` lists the tables with how many rows each holds; `GET ?table=name&page=0` gives one page of one table.
 * Sealed keys are not sent, and long values are cut. For admins only.
 */
export async function GET(request: Request) {
  if (!isAdmin(request)) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  const query = neonQuery() ?? localQuery();
  if (!query) return NextResponse.json({ error: "There is no database to show." }, { status: 404, headers: NO_STORE });
  try {
    const names = ((await query(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name`)) as { table_name: string }[]).map((r) => r.table_name);
    const url = new URL(request.url);
    const table = url.searchParams.get("table");
    if (table === null) {
      const tables = [];
      for (const name of names) tables.push({ name, rows: Number(((await query(`SELECT count(*) AS n FROM "${name.replace(/"/g, '""')}"`))[0] as { n: unknown }).n) });
      return NextResponse.json({ tables }, { headers: NO_STORE });
    }
    if (!names.includes(table)) return NextResponse.json({ error: "There is no such table." }, { status: 404, headers: NO_STORE });
    const page = Math.max(0, Math.floor(Number(url.searchParams.get("page"))) || 0);
    const quoted = `"${table.replace(/"/g, '""')}"`;
    const total = Number(((await query(`SELECT count(*) AS n FROM ${quoted}`))[0] as { n: unknown }).n);
    const rows = await query(`SELECT * FROM ${quoted} ORDER BY 1 LIMIT ${PAGE} OFFSET ${page * PAGE}`);
    const columns = rows.length > 0 ? Object.keys(rows[0]) : (((await query(`SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = $1 ORDER BY ordinal_position`, [table])) as { column_name: string }[]).map((c) => c.column_name));
    return NextResponse.json({ table, columns, hidden: columns.filter((c) => HIDDEN.has(c)), rows: rows.map((r) => columns.map((c) => (HIDDEN.has(c) ? null : clip(r[c])))), total, page, pageSize: PAGE }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "The database couldn't be read. Try again." }, { status: 500, headers: NO_STORE });
  }
}

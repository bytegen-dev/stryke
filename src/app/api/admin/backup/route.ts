import { NextResponse } from "next/server";
import { connectDb } from "@/lib/db.ts";
import { isAdmin } from "@/lib/server/adminAuth.ts";

export const maxDuration = 60;

/** Tables that only hold short-lived sign-in codes: not worth keeping. */
const SKIP = new Set(["auth_nonces"]);

/**
 * A copy of the whole database as one JSON file: every table with all its rows. Saved keys stay sealed as they are stored, so the file is no more readable than the
 * database. For admins only.
 */
export async function GET(request: Request) {
  if (!isAdmin(request)) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: { "cache-control": "no-store" } });
  const sql = connectDb();
  if (!sql) return NextResponse.json({ error: "There is no database to copy." }, { status: 404, headers: { "cache-control": "no-store" } });
  try {
    const names = (await sql.query(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name`)) as { table_name: string }[];
    const tables: Record<string, unknown[]> = {};
    for (const { table_name } of names) {
      if (SKIP.has(table_name)) continue;
      tables[table_name] = (await sql.query(`SELECT * FROM "${table_name.replace(/"/g, '""')}"`)) as unknown[];
    }
    const at = new Date();
    const body = JSON.stringify({ app: "stryke-cotrader", takenAt: at.toISOString(), tables }, (_k, v) => (typeof v === "bigint" ? v.toString() : v));
    return new Response(body, {
      headers: {
        "content-type": "application/json",
        "content-disposition": `attachment; filename="stryke-backup-${at.toISOString().slice(0, 10)}.json"`,
        "cache-control": "no-store",
      },
    });
  } catch {
    return NextResponse.json({ error: "The copy didn't finish. Try again." }, { status: 500, headers: { "cache-control": "no-store" } });
  }
}

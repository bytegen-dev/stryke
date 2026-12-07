import { NextResponse } from "next/server";
import { localQuery } from "@/lib/db/local.ts";
import { neonQuery } from "@/lib/db/query.ts";
import { isAdmin } from "@/lib/server/adminAuth.ts";

export const maxDuration = 60;

/** Tables that only hold short-lived sign-in codes: not worth keeping. */
const SKIP = new Set(["auth_nonces"]);
const NO_STORE = { "cache-control": "no-store" };
const json = (v: unknown) => JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x));

/**
 * A copy of the whole database as one JSON file: every table with all its rows. It is written out table by table as it is read, because a function cannot return one
 * response of more than a few megabytes in one piece. Saved keys stay sealed as they are stored, so the file is no more readable than the database. For admins only.
 */
export async function GET(request: Request) {
  if (!isAdmin(request)) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  // The same database the rest of the app uses: Neon, or in development the local one kept in a folder.
  const query = neonQuery() ?? localQuery();
  if (!query) return NextResponse.json({ error: "There is no database to copy." }, { status: 404, headers: NO_STORE });
  let names: string[];
  try {
    const rows = (await query(`SELECT table_name FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE' ORDER BY table_name`)) as { table_name: string }[];
    names = rows.map((r) => r.table_name).filter((n) => !SKIP.has(n));
  } catch {
    return NextResponse.json({ error: "The copy didn't start. Try again." }, { status: 500, headers: NO_STORE });
  }
  const at = new Date();
  const enc = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        controller.enqueue(enc.encode(`{"app":"stryke-cotrader","takenAt":${json(at.toISOString())},"tables":{`));
        for (let i = 0; i < names.length; i++) {
          const rows = (await query(`SELECT * FROM "${names[i].replace(/"/g, '""')}"`)) as unknown[];
          controller.enqueue(enc.encode(`${i ? "," : ""}${json(names[i])}:[`));
          for (let r = 0; r < rows.length; r++) controller.enqueue(enc.encode(`${r ? "," : ""}${json(rows[r])}`));
          controller.enqueue(enc.encode("]"));
        }
        controller.enqueue(enc.encode("}}"));
        controller.close();
      } catch (e) {
        controller.error(e);
      }
    },
  });
  return new Response(body, {
    headers: { "content-type": "application/json", "content-disposition": `attachment; filename="stryke-backup-${at.toISOString().slice(0, 10)}.json"`, ...NO_STORE },
  });
}

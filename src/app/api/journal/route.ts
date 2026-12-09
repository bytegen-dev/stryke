import { NextResponse } from "next/server";
import { traceOf } from "@/lib/journal/recall.ts";
import { lessonsOf, memoryCompare } from "@/lib/journal/lessons.ts";
import { statsOf } from "@/lib/journal/stats.ts";
import type { JournalKind, JournalStatus } from "@/lib/journal/types.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { getStores } from "@/lib/server/stores.ts";

const NO_STORE = { "cache-control": "no-store" };
const KINDS: JournalKind[] = ["spot", "perp", "strike", "predict"];
const STATUSES: JournalStatus[] = ["pending", "taken", "declined", "skipped"];

/**
 * The signed-in account's journal: the trades its CoTraders suggested, newest first, with how each turned out, and the numbers over all of them.
 *
 *   GET /api/journal?kind=spot|perp|strike|predict&status=pending|taken|declined|skipped
 *
 * -> { entries, stats, lessons, compare, traces } (`traces`: for each entry, what the journal held for its market when it was made) (the lessons and the with-or-without-memory comparison cover all entries, whatever the filter). 401 when not signed in. Only the account's own entries are ever returned.
 */
export async function GET(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const url = new URL(request.url);
  const kind = KINDS.find((k) => k === url.searchParams.get("kind"));
  const status = STATUSES.find((s) => s === url.searchParams.get("status"));
  const store = getStores().journal;
  const [entries, all] = await Promise.all([store.list(account.id, { limit: 200, kind, status }), store.list(account.id, { limit: 1000 })]);
  return NextResponse.json({ entries, stats: statsOf(all), lessons: lessonsOf(all), compare: memoryCompare(all), traces: Object.fromEntries(entries.map((e) => [e.id, traceOf(all, e)])) }, { headers: NO_STORE });
}

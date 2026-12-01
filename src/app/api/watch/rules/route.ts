import { NextResponse } from "next/server";
import { accountFor } from "@/lib/server/auth.ts";
import { getStores } from "@/lib/server/stores.ts";
import { parseRules } from "@/lib/watch/rules.ts";
import { toPublic } from "@/lib/watch/public.ts";

/**
 * Changes a watch's rules.
 *
 *   POST { "id": "<watch id>", "rules": { "stopAlertPct", "trims": [{ "atGainPct", "sellPct" }], "giveBackPct", "dailyTarget", "dailyMaxLoss" } }
 *
 * Only valid values are kept (see parseRules); the rules saved are sent back. 401 not signed in, 404 not the account's watch.
 */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { id?: unknown; rules?: unknown } | null;
  const id = typeof body?.id === "string" ? body.id : "";
  const { watches } = getStores();
  if (!(await watches.get(account.id, id))) return NextResponse.json({ error: "That wallet isn't being watched." }, { status: 404 });
  await watches.update(account.id, id, { rules: parseRules(body?.rules) });
  const saved = await watches.get(account.id, id);
  return NextResponse.json({ watch: saved ? toPublic(saved) : null }, { headers: { "cache-control": "no-store" } });
}

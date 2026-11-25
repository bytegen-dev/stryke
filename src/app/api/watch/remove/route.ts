import { NextResponse, after } from "next/server";
import { accountFor } from "@/lib/server/auth.ts";
import { getStores } from "@/lib/server/stores.ts";
import { syncWebhookNow } from "@/lib/server/webhook.ts";

/** Stops watching a wallet, and forgets its alerts. `POST { "id": "<watch id>" }`. 401 not signed in, 404 not the account's watch. */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { id?: unknown } | null;
  const removed = typeof body?.id === "string" && (await getStores().watches.remove(account.id, body.id));
  if (!removed) return NextResponse.json({ error: "That wallet isn't being watched." }, { status: 404 });
  after(syncWebhookNow);
  return NextResponse.json({ ok: true }, { headers: { "cache-control": "no-store" } });
}

import { NextResponse } from "next/server";
import { accountFor } from "@/lib/server/auth.ts";
import { getStores } from "@/lib/server/stores.ts";

/** Stops sending push notifications to this browser. `POST { "endpoint": "https://..." }`. 401 not signed in. Always answers ok: a browser that was not there is already off. */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { endpoint?: unknown } | null;
  if (typeof body?.endpoint === "string") await getStores().push.removeFor(account.id, body.endpoint);
  return NextResponse.json({ ok: true }, { headers: { "cache-control": "no-store" } });
}

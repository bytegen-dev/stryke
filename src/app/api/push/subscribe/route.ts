import { NextResponse } from "next/server";
import { accountFor } from "@/lib/server/auth.ts";
import { getStores } from "@/lib/server/stores.ts";

const b64url = /^[A-Za-z0-9_-]{8,512}={0,2}$/;

/**
 * Saves this browser to receive push notifications for the signed-in account.
 *
 *   POST { "subscription": { "endpoint": "https://...", "keys": { "p256dh": "...", "auth": "..." } } }     what the browser's pushManager.subscribe() gives
 *
 * 401 not signed in, 400 a subscription that is not valid.
 */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { subscription?: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } } } | null;
  const s = body?.subscription;
  const endpoint = s?.endpoint;
  const p256dh = s?.keys?.p256dh;
  const auth = s?.keys?.auth;
  if (typeof endpoint !== "string" || !endpoint.startsWith("https://") || endpoint.length > 2048 || typeof p256dh !== "string" || !b64url.test(p256dh) || typeof auth !== "string" || !b64url.test(auth)) {
    return NextResponse.json({ error: "That isn't a valid notification subscription." }, { status: 400 });
  }
  await getStores().push.add(account.id, { endpoint, p256dh, auth });
  return NextResponse.json({ ok: true }, { headers: { "cache-control": "no-store" } });
}

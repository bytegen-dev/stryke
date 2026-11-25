import { NextResponse } from "next/server";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { hashSecret } from "@/lib/hash.ts";
import { getVapid } from "@/lib/push/notify.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { notifyAccount } from "@/lib/server/notify.ts";
import { getStores } from "@/lib/server/stores.ts";

/** Sends a test notification to the signed-in account's browsers, so the person can see it works. 401 not signed in, 409 no browser is subscribed, 429 too many, 503 not set up. */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401 });
  if (!getVapid()) return NextResponse.json({ error: "Notifications aren't set up yet." }, { status: 503 });
  const limit = await hitRateLimit(`push-test:${hashSecret(account.id).slice(0, 16)}`, 5, 600);
  if (!limit.ok) return NextResponse.json({ error: "Too many tests. Try again in a few minutes." }, { status: 429, headers: { "retry-after": String(limit.resetSeconds) } });
  if ((await getStores().push.list(account.id)).length === 0) return NextResponse.json({ error: "Turn notifications on first." }, { status: 409 });
  await notifyAccount(account.id, [{ title: "Notifications are on", body: "This is a test. Alerts from your rules will look like this.", url: "/watch", tag: "test" }]);
  return NextResponse.json({ ok: true }, { headers: { "cache-control": "no-store" } });
}

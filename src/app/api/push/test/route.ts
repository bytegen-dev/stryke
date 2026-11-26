import { NextResponse } from "next/server";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { hashSecret } from "@/lib/hash.ts";
import { getVapid } from "@/lib/push/notify.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { notifyAccount } from "@/lib/server/notify.ts";
import { getStores } from "@/lib/server/stores.ts";

/**
 * Sends a test notification to the signed-in account's browsers, so the person can see it works. `{ ok: true, sent }` says how many the push service accepted: it
 * cannot say whether the device then showed it. 401 not signed in, 409 no browser is subscribed, 410 the browser was forgotten by its push service, 429 too many,
 * 502 the push service did not take it, 503 not set up.
 */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401 });
  if (!getVapid()) return NextResponse.json({ error: "Notifications aren't set up yet." }, { status: 503 });
  const limit = await hitRateLimit(`push-test:${hashSecret(account.id).slice(0, 16)}`, 5, 600);
  if (!limit.ok) return NextResponse.json({ error: "Too many tests. Try again in a few minutes." }, { status: 429, headers: { "retry-after": String(limit.resetSeconds) } });
  if ((await getStores().push.list(account.id)).length === 0) return NextResponse.json({ error: "Turn notifications on first." }, { status: 409 });
  const result = await notifyAccount(account.id, [{ title: "Notifications are on", body: "This is a test. Alerts from your rules will look like this.", url: "/wallets", tag: "test" }]);
  if (result && result.sent === 0 && result.removed > 0) return NextResponse.json({ error: "This browser is no longer registered. Turn notifications off and on again." }, { status: 410 });
  if (!result || result.sent === 0) return NextResponse.json({ error: "The notification service didn't take it. Try again in a moment." }, { status: 502 });
  return NextResponse.json({ ok: true, sent: result.sent }, { headers: { "cache-control": "no-store" } });
}

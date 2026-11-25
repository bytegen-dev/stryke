import { NextResponse } from "next/server";
import { getVapid } from "@/lib/push/notify.ts";

/** The public key a browser needs to subscribe to this app's push messages: `{ publicKey }`. 503 when push is not set up (no VAPID keys). */
export function GET() {
  const vapid = getVapid();
  if (!vapid) return NextResponse.json({ error: "Notifications aren't set up yet." }, { status: 503 });
  return NextResponse.json({ publicKey: vapid.publicKey }, { headers: { "cache-control": "no-store" } });
}

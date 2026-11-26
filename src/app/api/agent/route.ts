import { NextResponse } from "next/server";
import { cleanProfile } from "@/lib/agent/profile.ts";
import { providerFromEnv } from "@/lib/agent/provider.ts";
import { DAILY_MESSAGES, dayOf } from "@/lib/agent/store.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { getStores } from "@/lib/server/stores.ts";

const NO_STORE = { "cache-control": "no-store" };
const today = () => dayOf(Math.floor(Date.now() / 1000));

/** The account's CoTrader: its profile and how many messages are left today. `registered` is false until they create it (the first save). `available` is false when the server has no model key, so the page can say it plainly. */
export async function GET(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const { agent } = getStores();
  return NextResponse.json({ profile: await agent.get(account.id), registered: await agent.has(account.id), left: await agent.left(account.id, today(), DAILY_MESSAGES), limit: DAILY_MESSAGES, available: providerFromEnv() !== null }, { headers: NO_STORE });
}

/** Saves the CoTrader's profile. `PUT { "name": "...", "tone": "calm", "personality": "...", "logo": "data:image/png;base64,..." }`. What is not valid is replaced by the default, and the saved profile comes back. */
export async function PUT(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Send the name, tone, note and logo." }, { status: 400, headers: NO_STORE });
  const profile = await getStores().agent.save(account.id, cleanProfile(body));
  return NextResponse.json({ profile }, { headers: NO_STORE });
}

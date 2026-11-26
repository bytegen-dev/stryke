import { NextResponse } from "next/server";
import { cleanProfile } from "@/lib/agent/profile.ts";
import { providerFromEnv } from "@/lib/agent/provider.ts";
import { DAILY_MESSAGES, dayOf, MAX_AGENTS } from "@/lib/agent/store.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { getStores } from "@/lib/server/stores.ts";

const NO_STORE = { "cache-control": "no-store" };
const today = () => dayOf(Math.floor(Date.now() / 1000));

/** The account's CoTraders, oldest first, and how many messages are left today. `available` is false when the server has no model key, so the page can say it plainly. */
export async function GET(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const { agent } = getStores();
  return NextResponse.json({ agents: await agent.list(account.id), left: await agent.left(account.id, today(), DAILY_MESSAGES), limit: DAILY_MESSAGES, max: MAX_AGENTS, available: providerFromEnv() !== null }, { headers: NO_STORE });
}

/** Makes a CoTrader. `POST { "name": "...", "tone": "calm", "personality": "...", "logo": "seed:..." }`. What is not valid is replaced by the default; the new CoTrader comes back (201). 409 when the account has the most it may. */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Send the name, tone, notes and picture." }, { status: 400, headers: NO_STORE });
  const created = await getStores().agent.create(account.id, cleanProfile(body));
  if (!created) return NextResponse.json({ error: `You can have up to ${MAX_AGENTS} CoTraders. Delete one to make another.` }, { status: 409, headers: NO_STORE });
  return NextResponse.json({ agent: created }, { status: 201, headers: NO_STORE });
}

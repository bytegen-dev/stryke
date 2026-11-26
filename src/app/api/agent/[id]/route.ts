import { NextResponse } from "next/server";
import { cleanProfile } from "@/lib/agent/profile.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { getStores } from "@/lib/server/stores.ts";

const NO_STORE = { "cache-control": "no-store" };
const NOT_FOUND = { error: "That CoTrader wasn't found." };

/** Saves a CoTrader's profile. `PUT { "name", "tone", "personality", "logo" }`; the saved CoTrader comes back. 404 when the account has none with that id. */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Send the name, tone, notes and picture." }, { status: 400, headers: NO_STORE });
  const saved = await getStores().agent.update(account.id, (await params).id, cleanProfile(body));
  return saved ? NextResponse.json({ agent: saved }, { headers: NO_STORE }) : NextResponse.json(NOT_FOUND, { status: 404, headers: NO_STORE });
}

/** Deletes a CoTrader for good. 404 when the account has none with that id. */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const removed = await getStores().agent.remove(account.id, (await params).id);
  return removed ? NextResponse.json({ ok: true }, { headers: NO_STORE }) : NextResponse.json(NOT_FOUND, { status: 404, headers: NO_STORE });
}

import { NextResponse } from "next/server";
import { accountFor } from "@/lib/server/auth.ts";
import { getStores } from "@/lib/server/stores.ts";

const NO_STORE = { "cache-control": "no-store" };

/** The saved conversation with a CoTrader, oldest first: `{ messages: [{ role, content, looked?, replyTo?, at }] }`. Empty when nothing has been said or there is no such CoTrader. */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  return NextResponse.json({ messages: await getStores().agent.messages(account.id, (await params).id) }, { headers: NO_STORE });
}

/** Forgets the saved conversation with a CoTrader (the CoTrader itself stays). */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  await getStores().agent.clearMessages(account.id, (await params).id);
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}

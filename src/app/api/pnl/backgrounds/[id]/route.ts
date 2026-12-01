import { NextResponse } from "next/server";
import { accountFor } from "@/lib/server/auth.ts";
import { getStores } from "@/lib/server/stores.ts";

const NO_STORE = { "cache-control": "no-store" };

/** One saved background's file, for its owner only (404 for anyone else's). */
export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const { id } = await params;
  const found = await getStores().pnl.get(account.id, id);
  if (!found) return NextResponse.json({ error: "No such background." }, { status: 404, headers: NO_STORE });
  return new Response(found.bytes as unknown as BodyInit, { headers: { "content-type": found.meta.mime, "cache-control": "private, max-age=3600", "x-content-type-options": "nosniff", "content-security-policy": "default-src 'none'; sandbox" } });
}

/** Forgets one saved background. 404 when the account has no such one. */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const { id } = await params;
  if (!(await getStores().pnl.remove(account.id, id))) return NextResponse.json({ error: "No such background." }, { status: 404, headers: NO_STORE });
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}

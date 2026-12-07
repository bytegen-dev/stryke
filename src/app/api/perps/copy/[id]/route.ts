import { NextResponse } from "next/server";
import { accountFor } from "@/lib/server/auth.ts";
import { getStores } from "@/lib/server/stores.ts";

const NO_STORE = { "cache-control": "no-store" };

/** PATCH { confirm: boolean } switches a copy between copying at once and asking first. DELETE stops it (positions already open are left as they are). */
export async function PATCH(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  const body = (await request.json().catch(() => null)) as { confirm?: unknown; notify?: unknown } | null;
  const id = (await ctx.params).id;
  const store = getStores().copy;
  if (typeof body?.notify === "boolean") {
    const done = await store.setNotify(account.id, id, body.notify);
    return done ? NextResponse.json({ ok: true }, { headers: NO_STORE }) : NextResponse.json({ error: "That copy wasn't found." }, { status: 404, headers: NO_STORE });
  }
  if (typeof body?.confirm !== "boolean") return NextResponse.json({ error: "Choose auto or ask first." }, { status: 400, headers: NO_STORE });
  const ok = await store.setConfirm(account.id, id, body.confirm);
  return ok ? NextResponse.json({ ok: true }, { headers: NO_STORE }) : NextResponse.json({ error: "That copy wasn't found." }, { status: 404, headers: NO_STORE });
}

export async function DELETE(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  const ok = await getStores().copy.stopSub(account.id, (await ctx.params).id);
  return ok ? NextResponse.json({ ok: true }, { headers: NO_STORE }) : NextResponse.json({ error: "That copy wasn't found." }, { status: 404, headers: NO_STORE });
}

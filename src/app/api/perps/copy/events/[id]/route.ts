import { NextResponse } from "next/server";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { getStores } from "@/lib/server/stores.ts";
import { approveEvent, declineEvent, realDeps } from "@/lib/server/copyWorker.ts";

const NO_STORE = { "cache-control": "no-store" };

/** POST { done: true }: the person placed the copy themselves, from the review dialog, so the event is settled.
 * POST { approve: boolean }: carries out a copy that was waiting for a yes (within two minutes of the trade), or drops it. */
export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  const limit = await hitRateLimit(`copy-confirm:${account.id}`, 60, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: NO_STORE });
  const body = (await request.json().catch(() => null)) as { approve?: unknown; done?: unknown } | null;
  const { id } = await ctx.params;
  const d = realDeps();
  if (body?.done === true) {
    const ev = await getStores().copy.getEvent(account.id, id);
    return NextResponse.json({ ok: ev ? await getStores().copy.resolveEvent(id, "done", "") : false }, { headers: NO_STORE });
  }
  if (body?.approve === true) {
    const r = await approveEvent(d, account.id, id);
    return r.ok ? NextResponse.json({ ok: true }, { headers: NO_STORE }) : NextResponse.json({ error: r.note }, { status: 400, headers: NO_STORE });
  }
  return NextResponse.json({ ok: await declineEvent(d, account.id, id) }, { headers: NO_STORE });
}

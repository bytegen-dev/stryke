import { NextResponse } from "next/server";
import { COPY_LEVERAGES, MAX_COPY_AMOUNT, MAX_FOLLOWS, MIN_COPY_AMOUNT, type JupSub } from "@/lib/perps/jupiterCopy.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { loadSubs, saveSubs } from "@/lib/server/jupiterCopy.ts";

const NO_STORE = { "cache-control": "no-store" };
const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;
const view = (subs: JupSub[]) => subs.map((s) => ({ lead: s.lead, mode: s.mode, amount: s.amount, maxLeverage: s.maxLeverage, startedAt: s.startedAt }));

/**
 * The traders the signed-in person copies on their Jupiter demo account (see lib/perps/jupiterCopy.ts).
 *
 *   GET                                                  ->   { subs: { lead, amount, maxLeverage, startedAt }[] }
 *   POST { action: "follow", lead, amount, maxLeverage } ->   { subs }
 *   POST { action: "watch", lead }                       ->   { subs }   (tells the person when the trader opens or closes)
 *   POST { action: "stop", lead }                        ->   { subs }
 *
 * 401 not signed in, 400 not valid, 429 too many.
 */
export async function GET(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  return NextResponse.json({ subs: view(await loadSubs(account.id)) }, { headers: NO_STORE });
}

export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  const limit = await hitRateLimit(`jup-copy:${account.id}`, 30, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: NO_STORE });
  const body = (await request.json().catch(() => null)) as { action?: unknown; lead?: unknown; amount?: unknown; maxLeverage?: unknown; mode?: unknown } | null;
  if (!body || typeof body.lead !== "string" || !ADDRESS.test(body.lead)) return NextResponse.json({ error: "Choose a trader to copy." }, { status: 400, headers: NO_STORE });
  const subs = await loadSubs(account.id);
  const rest = subs.filter((s) => s.lead !== body.lead);
  if (body.action === "stop") {
    await saveSubs(account.id, rest);
    return NextResponse.json({ subs: view(rest) }, { headers: NO_STORE });
  }
  if (body.action === "watch") {
    if (rest.length >= MAX_FOLLOWS) return NextResponse.json({ error: `You can follow up to ${MAX_FOLLOWS} traders. Stop one first.` }, { status: 400, headers: NO_STORE });
    const next = [...rest, { lead: body.lead, mode: "watch" as const, amount: 0, maxLeverage: 1, startedAt: Math.floor(Date.now() / 1000), seen: null, held: {}, checkedAt: 0 }];
    await saveSubs(account.id, next);
    return NextResponse.json({ subs: view(next) }, { headers: NO_STORE });
  }
  if (body.action !== "follow") return NextResponse.json({ error: "Choose what to do." }, { status: 400, headers: NO_STORE });
  const amount = Number(body.amount);
  const maxLeverage = Number(body.maxLeverage);
  if (!Number.isFinite(amount) || amount < MIN_COPY_AMOUNT || amount > MAX_COPY_AMOUNT) return NextResponse.json({ error: `Copy with $${MIN_COPY_AMOUNT} to $${MAX_COPY_AMOUNT} for each position.` }, { status: 400, headers: NO_STORE });
  if (!(COPY_LEVERAGES as readonly number[]).includes(maxLeverage)) return NextResponse.json({ error: "Choose a leverage from the list." }, { status: 400, headers: NO_STORE });
  if (rest.length >= MAX_FOLLOWS) return NextResponse.json({ error: `You can copy up to ${MAX_FOLLOWS} traders. Stop one first.` }, { status: 400, headers: NO_STORE });
  const next = [...rest, { lead: body.lead, mode: "copy" as const, amount, maxLeverage, startedAt: Math.floor(Date.now() / 1000), seen: null, held: {}, checkedAt: 0 }];
  await saveSubs(account.id, next);
  return NextResponse.json({ subs: view(next) }, { headers: NO_STORE });
}

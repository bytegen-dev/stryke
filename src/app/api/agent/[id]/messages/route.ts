import { NextResponse } from "next/server";
import { proposalKey } from "@/lib/agent/paperTrade.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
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

/** The longest note about a trade made through the CoTrader that is kept. */
const MAX_NOTE = 600;

/**
 * Keeps what happened to a trade a CoTrader suggested, so the chat shows it again after a reload.
 *
 *   { say: "..." }                          ->  the CoTrader's note that it was made, added to the conversation
 *   { proposal: {...}, result: "placed" | "declined" }   ->  how that suggestion ended, shown on its card
 *
 * 401 not signed in, 400 something else was sent, 429 too many, 404 no such CoTrader or no such suggestion.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const limit = await hitRateLimit(`agent-note:${account.id}`, 60, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: NO_STORE });
  const { id } = await params;
  const body = (await request.json().catch(() => null)) as { say?: unknown; proposal?: unknown; result?: unknown } | null;
  const agent = getStores().agent;
  if (typeof body?.say === "string" && body.say.trim()) {
    if (!(await agent.get(account.id, id))) return NextResponse.json({ error: "No such CoTrader." }, { status: 404, headers: NO_STORE });
    await agent.addMessages(account.id, id, [{ role: "assistant", content: body.say.trim().slice(0, MAX_NOTE), at: Date.now() }]);
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  }
  if (body?.proposal && (body.result === "placed" || body.result === "declined")) {
    const found = await agent.settleProposal(account.id, id, body.proposal, body.result);
    // The journal learns what was done with it. A suggestion kept in the chat but not in the journal (made before it existed) simply has no entry.
    if (found) await getStores().journal.answer(account.id, id, proposalKey(body.proposal), body.result === "placed" ? "taken" : "declined").catch(() => false);
    return found ? NextResponse.json({ ok: true }, { headers: NO_STORE }) : NextResponse.json({ error: "No such suggestion." }, { status: 404, headers: NO_STORE });
  }
  return NextResponse.json({ error: "Nothing to keep." }, { status: 400, headers: NO_STORE });
}

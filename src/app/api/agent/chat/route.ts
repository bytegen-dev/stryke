import { NextResponse } from "next/server";
import { chat } from "@/lib/agent/chat.ts";
import { cleanHistory } from "@/lib/agent/history.ts";
import { tokenNames } from "@/lib/agent/names.ts";
import { openAiCompatible, ProviderError, providerFromEnv } from "@/lib/agent/provider.ts";
import { DAILY_MESSAGES, dayOf } from "@/lib/agent/store.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { getStores } from "@/lib/server/stores.ts";

const NO_STORE = { "cache-control": "no-store" };

/**
 * Asks a CoTrader something. `POST { "agentId": "...", "messages": [{ "role": "user", "content": "..." }] }` -> `{ reply, looked, left }`.
 * 401 not signed in, 400 nothing to answer, 404 no such CoTrader, 429 today's messages are used up, 503 the model is not set up, is busy or could not be reached.
 */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const body = (await request.json().catch(() => null)) as { messages?: unknown; agentId?: unknown } | null;
  const history = cleanHistory(body?.messages);
  if (!history) return NextResponse.json({ error: "Write a message first." }, { status: 400, headers: NO_STORE });
  const provider = providerFromEnv();
  if (!provider) return NextResponse.json({ error: "Your CoTrader can't chat right now." }, { status: 503, headers: NO_STORE });

  const { agent, watches } = getStores();
  const me = typeof body?.agentId === "string" ? await agent.get(account.id, body.agentId) : null;
  if (!me) return NextResponse.json({ error: "That CoTrader wasn't found. Open the Agents screen to make one." }, { status: 404, headers: NO_STORE });
  const taken = await agent.take(account.id, dayOf(Math.floor(Date.now() / 1000)), DAILY_MESSAGES);
  if (!taken.ok) return NextResponse.json({ error: "You've used today's messages. They come back tomorrow.", left: 0 }, { status: 429, headers: NO_STORE });

  try {
    const [list, alerts] = await Promise.all([watches.list(account.id), watches.listAlerts(account.id, 25)]);
    const result = await chat(openAiCompatible(provider), me, history, { watches: list, alerts, names: tokenNames });
    return NextResponse.json({ reply: result.reply, looked: result.looked, left: taken.left }, { headers: NO_STORE });
  } catch (e) {
    // A free model is shared by many people and is sometimes busy: say so, and that trying again is the fix.
    const busy = e instanceof ProviderError && e.status === 429;
    return NextResponse.json({ error: busy ? "Your CoTrader is busy right now. Try again in a minute." : "Your CoTrader can't be reached right now. Try again in a moment.", left: taken.left }, { status: 503, headers: NO_STORE });
  }
}

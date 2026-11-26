import { NextResponse } from "next/server";
import { chat } from "@/lib/agent/chat.ts";
import { resolvesPublic } from "@/lib/agent/endpoint.ts";
import { cleanHistory, lastUserTurn } from "@/lib/agent/history.ts";
import { tokenNames } from "@/lib/agent/names.ts";
import { openAiCompatible, ProviderError, providerFromEnv, type ProviderConfig } from "@/lib/agent/provider.ts";
import { open, secretFromEnv } from "@/lib/agent/secret.ts";
import { DAILY_MESSAGES, dayOf } from "@/lib/agent/store.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { getStores } from "@/lib/server/stores.ts";

const NO_STORE = { "cache-control": "no-store" };

/**
 * Asks a CoTrader something. `POST { "agentId": "...", "messages": [{ "role": "user", "content": "..." }] }` -> `{ reply, looked, left }`.
 * The answer comes from the person's own model account when they have connected one (no daily limit, their provider bills them), else from the shared one (a daily limit).
 * An error that can be fixed by connecting an account carries `setup`: "connect" (nothing is behind the chat), "reconnect" (their own account was not accepted) or "model" (their provider no longer has the model they chose).
 * 401 not signed in, 400 nothing to answer, 404 no such CoTrader, 409 it is in sleep mode, 429 today's messages are used up, 503 the model is not set up, is busy or could not be reached.
 */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const body = (await request.json().catch(() => null)) as { messages?: unknown; agentId?: unknown } | null;
  const history = cleanHistory(body?.messages);
  if (!history) return NextResponse.json({ error: "Write a message first." }, { status: 400, headers: NO_STORE });

  const { agent, watches, accounts } = getStores();
  const me = typeof body?.agentId === "string" ? await agent.get(account.id, body.agentId) : null;
  if (!me) return NextResponse.json({ error: "That CoTrader wasn't found. Open the Agents screen to make one." }, { status: 404, headers: NO_STORE });

  if (me.asleep) return NextResponse.json({ error: `${me.name} is in sleep mode. Turn it off on the Agents screen to chat.` }, { status: 409, headers: NO_STORE });

  // Their own account if they have connected one, else the shared one.
  let provider: ProviderConfig | null = providerFromEnv();
  const own = await agent.getProvider(account.id);
  if (own) {
    const secret = secretFromEnv();
    const apiKey = secret ? open(own.keyEnc, secret) : null;
    // The address is checked again now, in case the name has since been pointed somewhere inside our network.
    if (!apiKey || !(await resolvesPublic(new URL(own.baseUrl).hostname))) return NextResponse.json({ error: "Your own model account can't be used right now. Reconnect it on the Agents screen.", setup: "reconnect" }, { status: 503, headers: NO_STORE });
    provider = { apiKey, baseUrl: own.baseUrl, model: own.model };
  }
  // With nothing behind the chat, the way out is to connect an account of their own, when this server can keep one.
  if (!provider) return NextResponse.json({ error: "Your CoTrader can't chat right now.", ...(secretFromEnv() ? { setup: "connect" } : {}) }, { status: 503, headers: NO_STORE });

  const taken = own ? null : await agent.take(account.id, dayOf(Math.floor(Date.now() / 1000)), DAILY_MESSAGES);
  if (taken && !taken.ok) {
    // The free messages are a taste: when they are used up, the way to carry on is their own OpenRouter account (when this server can keep one), else tomorrow.
    const canConnect = secretFromEnv() !== null;
    const error = canConnect ? `You've used your ${DAILY_MESSAGES} free messages for today. Connect your OpenRouter account to keep chatting, or come back tomorrow.` : `You've used your ${DAILY_MESSAGES} free messages for today. They come back tomorrow.`;
    return NextResponse.json({ error, left: 0, ...(canConnect ? { setup: "connect" } : {}) }, { status: 429, headers: NO_STORE });
  }
  const left = taken ? { left: taken.left } : {};

  try {
    const [list, alerts, who] = await Promise.all([watches.list(account.id), watches.listAlerts(account.id, 25), accounts.getProfile(account.id)]);
    const result = await chat(openAiCompatible(provider), me, history, { watches: list, alerts, names: tokenNames }, who.displayName);
    // The exchange is kept, so the conversation is still there after a reload. (A failed one is not: nothing was answered.)
    const said = lastUserTurn(body?.messages);
    if (said) {
      const now = Date.now();
      await agent.addMessages(account.id, me.id, [
        { role: "user", content: said.content, ...(said.replyTo ? { replyTo: said.replyTo } : {}), at: now },
        { role: "assistant", content: result.reply, looked: result.looked, at: now + 1 },
      ]).catch((e) => console.error("agent chat not saved:", e instanceof Error ? e.message : e));
    }
    return NextResponse.json({ reply: result.reply, looked: result.looked, ...left }, { headers: NO_STORE });
  } catch (e) {
    const status = e instanceof ProviderError ? e.status : 0;
    // For whoever runs the server: what went wrong, in the provider's words. (Nothing the person wrote and no key is in it.)
    console.error("agent chat failed:", e instanceof ProviderError ? `provider answered ${e.status}: ${e.detail}` : e instanceof Error ? e.message : e);
    // A free model is shared by many people and is sometimes busy: say so, and that trying again is the fix. On their own account, say what their provider said.
    const error =
      own && (status === 401 || status === 403) ? "Your provider didn't accept your key. Reconnect it on the Agents screen."
      : own && status === 404 ? "That model isn't available on your provider anymore. Choose another under Chat connection."
      : own && status === 402 ? "Your provider says your account is out of credits. Add credits there and try again."
      : status === 429 ? "Your CoTrader is busy right now. Try again in a minute."
      : "Your CoTrader can't be reached right now. Try again in a moment.";
    return NextResponse.json({ error, ...(own && (status === 401 || status === 403) ? { setup: "reconnect" } : own && status === 404 ? { setup: "model" } : {}), ...left }, { status: 503, headers: NO_STORE });
  }
}

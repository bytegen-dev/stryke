import { viewRun } from "@/lib/autopilot/view.ts";
import { readMarkets } from "@/lib/server/autopilotRun.ts";
import { recall } from "@/lib/journal/recall.ts";
import { checkTokens } from "@/lib/safety/check.ts";
import { entriesFromProposals } from "@/lib/journal/entry.ts";
import { NextResponse } from "next/server";
import { englishName, localeOfRequest } from "@/i18n/locales.ts";
import { fetchNews } from "@/lib/news/rss.ts";
import { fetchHeadlines, newsConfigured } from "@/lib/news/cryptopanic.ts";
import { fetchCandles } from "@/lib/perps/analysis.ts";
import { chat, type ChatHooks } from "@/lib/agent/chat.ts";
import { resolvesPublic } from "@/lib/agent/endpoint.ts";
import { cleanHistory, lastUserTurn, unquoted } from "@/lib/agent/history.ts";
import { tokenDetails, tokenNames, tokenProject } from "@/lib/agent/names.ts";
import { floorHolders } from "@/lib/server/floorHolders.ts";
import { chainOfAddress } from "@/lib/tokens/chainOf.ts";
import { chatFailure } from "@/lib/agent/errors.ts";
import { configEnv } from "@/lib/server/appSettings.ts";
import { openAiCompatible, ProviderError, providerFromEnv, type ProviderConfig } from "@/lib/agent/provider.ts";
import { modelFor } from "@/lib/agent/models.ts";
import { open, secretFromEnv } from "@/lib/agent/secret.ts";
import { DAILY_MESSAGES, dayOf } from "@/lib/agent/store.ts";
import { receipt, walletChatFor, type WalletChat } from "@/lib/agentWallet/chat.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { paperSnapshots } from "@/lib/server/paperSnapshot.ts";
import { demoPerpsView } from "@/lib/server/demoPerps.ts";
import { predictState } from "@/lib/server/predict.ts";
import { liveEvents } from "@/lib/server/jupiterPredict.ts";
import { listPositions, liveTradingOn, maxOrderUsd } from "@/lib/server/jupiterOrder.ts";
import { readLive } from "@/lib/server/livePerps.ts";
import { readStrikeState } from "@/lib/server/strike.ts";
import { liveView } from "@/lib/perps/live.ts";
import { tradingKeyId } from "@/lib/perps/agents.ts";
import { isEvmAddress } from "@/lib/perps/signed.ts";
import { isAddressFor } from "@/lib/chain/chains.ts";
import { byName, getMarkets } from "@/lib/perps/markets.ts";
import { lookTrader } from "@/lib/server/traderLook.ts";
import { topTraders } from "@/lib/server/traders.ts";
import { getStores } from "@/lib/server/stores.ts";

const NO_STORE = { "cache-control": "no-store" };

// A real trade waits for Solana to confirm it, on top of the model's own time.
export const maxDuration = 120;

/**
 * Asks a CoTrader something. `POST { "agentId": "...", "messages": [{ "role": "user", "content": "..." }] }` -> `{ reply, looked, proposals, left }` (`proposals`: paper trades it suggested, to be reviewed and approved by the person: it places nothing).
 * The answer comes from the person's own model account when they have connected one (no daily limit, their provider bills them), else from the shared one (a daily limit).
 * An error that can be fixed by connecting an account carries `setup`: "connect" (nothing is behind the chat), "reconnect" (their own account was not accepted) or "model" (their provider no longer has the model they chose).
 * 401 not signed in, 400 nothing to answer, 404 no such CoTrader, 409 it is in sleep mode, 429 today's messages are used up, 503 the model is not set up, is busy or could not be reached.
 */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const body = (await request.json().catch(() => null)) as { messages?: unknown; agentId?: unknown; shareName?: unknown; perpsWallet?: unknown; demoWallet?: unknown; liveWallet?: unknown; stream?: unknown; fast?: unknown; demo?: unknown } | null;
  const history = cleanHistory(body?.messages);
  if (!history) return NextResponse.json({ error: "Write a message first." }, { status: 400, headers: NO_STORE });

  const { agent, watches, accounts } = getStores();
  const me = typeof body?.agentId === "string" ? await agent.get(account.id, body.agentId) : null;
  if (!me) return NextResponse.json({ error: "That CoTrader wasn't found. Open the Agents screen to make one." }, { status: 404, headers: NO_STORE });

  if (me.asleep) return NextResponse.json({ error: `${me.name} is in sleep mode. Turn it off on the Agents screen to chat.` }, { status: 409, headers: NO_STORE });

  // Their own account if they have connected one, else the shared one.
  let provider: ProviderConfig | null = providerFromEnv(await configEnv());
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

  // The model this CoTrader was set to, when it was set to one: on their own account any model, on the shared one only a free one.
  provider = { ...provider, model: modelFor(me.model, provider.model, own !== null, own?.kind === "openrouter"), fast: body?.fast === true };

  const day = dayOf(Math.floor(Date.now() / 1000));
  const taken = own ? null : await agent.take(account.id, day, DAILY_MESSAGES);
  if (taken && !taken.ok) {
    // The free messages are a taste: when they are used up, the way to carry on is their own OpenRouter account (when this server can keep one), else tomorrow.
    const canConnect = secretFromEnv() !== null;
    const error = canConnect ? `You've used your ${DAILY_MESSAGES} free messages for today. Connect your OpenRouter account to keep chatting, or come back tomorrow.` : `You've used your ${DAILY_MESSAGES} free messages for today. They come back tomorrow.`;
    return NextResponse.json({ error, left: 0, ...(canConnect ? { setup: "connect" } : {}) }, { status: 429, headers: NO_STORE });
  }
  const left = taken ? { left: taken.left } : {};

  const work = async (hooks: ChatHooks): Promise<{ status: number; body: Record<string, unknown> }> => {
  let wallet: WalletChat | null = null;
  try {
    const perpMarkets = once(async () => byName(await getMarkets()));
    // The Solana wallet whose demo account this device trades: only an address, so only a public account is read with it.
    const demoWallet = typeof body?.demoWallet === "string" && isAddressFor("solana", body.demoWallet) ? body.demoWallet : null;
    // The Solana wallet this device trades live prediction markets with: only an address, so only public positions are read.
    const liveWallet = typeof body?.liveWallet === "string" && isAddressFor("solana", body.liveWallet) ? body.liveWallet : null;
    const [list, alerts, who] = await Promise.all([watches.list(account.id), watches.listAlerts(account.id, 25), accounts.getProfile(account.id)]);
    wallet = body?.demo === true ? null : await walletChatFor(account.id, me.id, history.filter((m) => m.role === "user").map((m) => unquoted(m.content)));
    const run = await getStores().autopilot.get(account.id);
    const result = await chat(openAiCompatible(provider), me, history, { watches: list, alerts, ...(run && run.agentId === me.id ? { autopilot: async () => viewRun(run, (await readMarkets()) ?? new Map()) } : {}), names: tokenNames, token: tokenDetails, chainOf: chainOfAddress, safety: async (mint, chain) => (await checkTokens(chain, [mint]))[mint], project: tokenProject, holders: floorHolders, demo: body?.demo === true, paper: () => paperSnapshots([...(demoWallet ? [demoWallet] : []), account.wallet, ...list.filter((w) => w.chain === "solana").map((w) => w.wallet)]),
      // The perps of the demo account of the Solana wallet the person trades demo with on this device (or the account's own wallet), and Hyperliquid's markets: both read
      // once per reply, however many tools ask.
      perps: once(async () => {
        const markets = await perpMarkets();
        return { account: await demoPerpsView(demoWallet ?? account.wallet, markets), markets };
      }),
      perpMarkets,
      // The prediction markets: the app's own on the chain when they can be read, the practice ones when not.
      predictMarkets: once(async () => {
        const s = await predictState();
        return s.markets;
      }),
      ...(wallet ? { wallet } : {}),
      strike: (net) => readStrikeState(account.id, net),
      journal: async (query) => recall(await getStores().journal.list(account.id, { limit: 500 }), query, Date.now()),
      ...(liveTradingOn() ? { liveMarkets: once(async () => { const events = await liveEvents(); return events ? { events, cap: maxOrderUsd() } : null; }) } : {}),
      ...(liveWallet ? { livePositions: once(() => listPositions(liveWallet)) } : {}),
      trader: lookTrader,
      topTraders: async (window, sort, limit) => (await topTraders(window, sort, limit)).traders,
      ...(isEvmAddress(body?.perpsWallet) ? { perpsWallet: body.perpsWallet.toLowerCase() } : {}),
      copies: once(async () => ({ subs: await getStores().copy.listSubs(account.id), events: await getStores().copy.listEvents(account.id, 20) })),
      candles: (coin, interval) => fetchCandles(coin, interval),
      news: (currency: string | null) => (newsConfigured() ? fetchHeadlines(currency) : fetchNews(currency)),
      // Live perps on Hyperliquid for that same wallet (real money), and whether trading is turned on for it here. None without an EVM wallet.
      ...(isEvmAddress(body?.perpsWallet)
        ? {
            livePerps: once(async () => {
              const wallet = body.perpsWallet as string;
              const [markets, state, key] = await Promise.all([perpMarkets(), readLive(wallet), getStores().tradingKeys.get(tradingKeyId(account.id, wallet))]);
              return { account: liveView(state.summary, state.orders, state.fills, markets), ready: key?.approved === true, markets };
            }),
          }
        : {}),
    }, body?.shareName === true ? who.displayName : "", hooks, englishName(localeOfRequest(request.headers.get("cookie"), request.headers.get("accept-language"))));
    // The exchange is kept, so the conversation is still there after a reload. (A failed one is not: nothing was answered.)
    const said = lastUserTurn(body?.messages);
    if (said) {
      const now = Date.now();
      await agent.addMessages(account.id, me.id, [
        { role: "user", content: said.content, ...(said.replyTo ? { replyTo: said.replyTo } : {}), at: now },
        { role: "assistant", content: result.reply, looked: result.looked, ...(result.proposals.length ? { proposals: result.proposals } : {}), at: now + 1 },
      ]).catch((e) => console.error("agent chat not saved:", e instanceof Error ? e.message : e));
    }
    // Each trade it suggested goes in the journal, to be scored later. Not being able to keep it never fails the answer.
    if (result.proposals.length) {
      const history = await getStores().journal.list(account.id, { limit: 500 }).catch(() => []);
      const now = Date.now();
      await getStores().journal.add(entriesFromProposals(result.proposals, { accountId: account.id, agentId: me.id, reply: result.reply, now, recalled: result.looked.includes("recall_journal"), looked: result.looked, scoredIn: (market) => recall(history, { market }, now).scored })).catch((e) => console.error("journal not saved:", e instanceof Error ? e.message : e));
    }
    return { status: 200, body: { reply: result.reply, looked: result.looked, proposals: result.proposals, ...left } };
  } catch (e) {
    const status = e instanceof ProviderError ? e.status : 0;
    // For whoever runs the server: what went wrong, in the provider's words. (Nothing the person wrote and no key is in it.)
    console.error("agent chat failed:", e instanceof ProviderError ? `provider answered ${e.status}: ${e.detail}` : e instanceof Error ? e.message : e);
    // Money moved before the answer failed: say so, keep it, and don't let it be asked for twice.
    if (wallet?.done.length) {
      const reply = receipt(wallet.done);
      const said = lastUserTurn(body?.messages);
      if (said) await agent.addMessages(account.id, me.id, [{ role: "user", content: said.content, at: Date.now() }, { role: "assistant", content: reply, looked: ["trade_with_wallet"], at: Date.now() + 1 }]).catch(() => {});
      return { status: 200, body: { reply, looked: ["trade_with_wallet"], proposals: [], ...left } };
    }
    // On the shared model a failure is on our side, and the way out is their own OpenRouter account; on their own account, say what their provider said.
    // A message that could not be answered is not charged: it goes back to the day's count.
    if (taken?.ok) await agent.refund(account.id, day).catch(() => {});
    const failure = chatFailure({ own: !!own, status, canConnect: secretFromEnv() !== null });
    return { status: 503, body: { error: failure.error, ...(failure.setup ? { setup: failure.setup } : {}), ...(taken?.ok ? { left: taken.left + 1 } : left) } };
  }
  };

  // A page that can show the answer as it forms asks for a stream: one JSON object a line (`delta`, `reset`, `tools`, then `done` or `error`), the same fields as the plain answer.
  if (body?.stream === true) {
    const encoder = new TextEncoder();
    const stream = new ReadableStream({
      async start(controller) {
        // A person who closed the page is gone: the answer is still finished and kept.
        const emit = (o: object) => {
          try {
            controller.enqueue(encoder.encode(`${JSON.stringify(o)}\n`));
          } catch {
            /* nobody is listening */
          }
        };
        const out = await work({ onText: (d) => emit({ t: "delta", d }), onReset: () => emit({ t: "reset" }), onTools: (names) => emit({ t: "tools", names }) });
        emit({ t: out.status === 200 ? "done" : "error", ...out.body });
        controller.close();
      },
    });
    return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" } });
  }
  const out = await work({});
  return NextResponse.json(out.body, { status: out.status, headers: NO_STORE });
}

/** Runs `f` the first time it is called and gives every later call the same answer (a failure is not kept, so a later call tries again). */
function once<T>(f: () => Promise<T>): () => Promise<T> {
  let p: Promise<T> | null = null;
  return () => (p ??= f().catch((e: unknown) => {
    p = null;
    throw e;
  }));
}

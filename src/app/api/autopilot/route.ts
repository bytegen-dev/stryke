import { NextResponse } from "next/server";
import { localeOfRequest } from "@/i18n/locales.ts";
import { holdingsOf, liveDeps } from "@/lib/server/agentWallet.ts";
import { maxStrikeOrderUsd, readStrikeState } from "@/lib/server/strike.ts";
import { DEFAULT_MAX_POSITION_PCT, startState } from "@/lib/autopilot/engine.ts";
import { cleanStart, planFor } from "@/lib/autopilot/plan.ts";
import { FADE_LEVERAGE } from "@/lib/autopilot/strategies.ts";
import { viewRun } from "@/lib/autopilot/view.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { readMarkets } from "@/lib/server/autopilotRun.ts";
import { getStores } from "@/lib/server/stores.ts";
import { keyStillApproved, readLive, tradingKeyFor } from "@/lib/server/livePerps.ts";

const NO_STORE = { "cache-control": "no-store" };

/** The signed-in account's Autopilot run, as the screen shows it: `{ run }`, with `run` null when it has never started one. 401 when not signed in. */
export async function GET(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const state = await getStores().autopilot.get(account.id);
  if (!state) return NextResponse.json({ run: null }, { headers: NO_STORE });
  return NextResponse.json({ run: viewRun(state, (await readMarkets()) ?? new Map()) }, { headers: NO_STORE });
}

/**
 * Starts a run on practice money: `POST { budget, targetPct, days, mode }` with `mode` "steady" or "active". The run trades by itself on a server-side practice account at Hyperliquid's
 * real prices; nothing real is ever involved. 400 for a request that is not allowed (the sentence says why), 409 when a run is already going, 401 when not signed in.
 */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const limit = await hitRateLimit(`autopilot:${account.id}`, 10, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: NO_STORE });
  const body: unknown = await request.json().catch(() => null);
  const cleaned = cleanStart(body);
  if (!cleaned.ok) return NextResponse.json({ error: cleaned.error }, { status: 400, headers: NO_STORE });
  const store = getStores().autopilot;
  const current = await store.get(account.id);
  if (current && (current.status === "running" || current.status === "paused")) return NextResponse.json({ error: "A run is already going. Stop it before starting another." }, { status: 409, headers: NO_STORE });
  const { wallet, venue, budget } = cleaned.value;
  // The most one position takes, so a run that every order limit would refuse is not started.
  const margin = (budget * (cleaned.value.rules?.positionPct ?? DEFAULT_MAX_POSITION_PCT)) / 100;
  // The CoTrader that reports it: one of this account's own, else the one the chat opens with. On Jupiter it is also whose wallet trades.
  const asked = (body as { agentId?: unknown } | null)?.agentId;
  const mine = await getStores().agent.list(account.id);
  const reporter = mine.find((a) => a.id === asked) ?? mine.find((a) => a.isDefault);
  if (venue === "jupiter") {
    const agentWallet = reporter ? await getStores().agentWallets.get(account.id, reporter.id) : null;
    if (!agentWallet || agentWallet.stopped) return NextResponse.json({ error: "Your CoTrader needs a wallet with trading on. Set it up on the Agents screen." }, { status: 400, headers: NO_STORE });
    const limit = Math.min(agentWallet.maxOrderUsd, agentWallet.maxDayUsd);
    if (margin > limit) return NextResponse.json({ error: `Each position would be $${Math.round(margin)}, over your CoTrader's $${limit} limit. Raise the limit on the Agents screen, or lower the budget or the most per position.` }, { status: 400, headers: NO_STORE });
    const held = await holdingsOf(agentWallet.address, liveDeps()).catch(() => null);
    if (!held) return NextResponse.json({ error: "The wallet can't be read right now. Try again in a moment." }, { status: 503, headers: NO_STORE });
    if (budget > held.usdc) return NextResponse.json({ error: "Your budget is more than the USDC in your CoTrader's wallet." }, { status: 400, headers: NO_STORE });
  }
  if (venue === "strike") {
    const order = margin * Math.min(planFor(cleaned.value.targetPct, cleaned.value.days).maxLeverage, FADE_LEVERAGE);
    if (order > maxStrikeOrderUsd()) return NextResponse.json({ error: `Each order would be $${Math.round(order)}, over the $${maxStrikeOrderUsd()} limit on Strike. Lower the budget or the most per position.` }, { status: 400, headers: NO_STORE });
    const strike = await readStrikeState(account.id, "mainnet").catch(() => null);
    if (!strike?.ready) return NextResponse.json({ error: "Connect Strike on Perps first." }, { status: 400, headers: NO_STORE });
    if (!strike.account || budget > strike.account.available) return NextResponse.json({ error: "Your budget is more than your Strike account has free." }, { status: 400, headers: NO_STORE });
  }
  if (wallet) {
    const key = await tradingKeyFor(account.id, wallet);
    if (!key || !(await keyStillApproved(wallet, key.address).catch(() => false))) return NextResponse.json({ error: "Turn on trading for this wallet on Perps first." }, { status: 400, headers: NO_STORE });
    const live = await readLive(wallet).catch(() => null);
    if (!live) return NextResponse.json({ error: "Hyperliquid can't be read right now. Try again in a moment." }, { status: 503, headers: NO_STORE });
    if (budget > live.summary.withdrawable) return NextResponse.json({ error: "Your budget is more than your Hyperliquid account has free." }, { status: 400, headers: NO_STORE });
  }
  const state = startState(cleaned.value, Math.floor(Date.now() / 1000));
  const practice = (body as { practiceVenue?: unknown } | null)?.practiceVenue;
  if (!state.live && (practice === "jupiter" || practice === "strike")) state.practiceVenue = practice;
  if (reporter) Object.assign(state, { agentId: reporter.id, locale: localeOfRequest(request.headers.get("cookie"), request.headers.get("accept-language")) });
  await store.save(account.id, state);
  return NextResponse.json({ run: viewRun(state, (await readMarkets()) ?? new Map()) }, { headers: NO_STORE });
}

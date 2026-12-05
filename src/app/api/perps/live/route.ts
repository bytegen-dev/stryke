import { NextResponse } from "next/server";
import { secretFromEnv } from "@/lib/agent/secret.ts";
import { tradingKeyId } from "@/lib/perps/agents.ts";
import { byName, getMarkets } from "@/lib/perps/markets.ts";
import { liveView } from "@/lib/perps/live.ts";
import { isEvmAddress, parseAction } from "@/lib/perps/signed.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { exchangeWith, keyStillApproved, readLive, readPerpPnl, runLiveAction, tradingKeyFor } from "@/lib/server/livePerps.ts";
import { getStores } from "@/lib/server/stores.ts";

const NO_STORE = { "cache-control": "no-store" };

/**
 * Live perps on Hyperliquid, for one of the signed-in person's EVM wallets (`wallet`). Real money: positions are opened and closed on Hyperliquid itself.
 *
 *   GET ?wallet=0x...                       ->   { account: LiveAccountView, ready, available }
 *   GET ?wallet=0x...&pnl=1                 ->   the same, with `pnl`: perps P&L over 24h, 7d and 30d (null if Hyperliquid didn't give it)
 *   POST { wallet, action: "open", ... }    ->   { account, note? }   the same actions as paper perps (see /api/perps/paper), except reset
 *
 * `ready` is whether the wallet has approved a trading key here (POST /api/perps/live/key) that Hyperliquid still has: orders need one. `available` is false when this server
 * can't keep trading keys, and then live perps can only be viewed. 401 not signed in, 400 an order that can't be placed (Hyperliquid's reason in `error`), 409 trading isn't
 * turned on for the wallet, 429 too many, 502 Hyperliquid can't be reached.
 */

/** Whether Hyperliquid still has a key approved, asked at most once a minute per wallet. */
const stillApproved = new Map<string, { at: number; ok: boolean }>();
async function ready(accountId: string, wallet: string): Promise<boolean> {
  const row = await getStores().tradingKeys.get(tradingKeyId(accountId, wallet));
  if (!row?.approved) return false;
  const id = `${wallet.toLowerCase()}:${row.address.toLowerCase()}`;
  const known = stillApproved.get(id);
  if (known && Date.now() - known.at < 60_000) return known.ok;
  const ok = await keyStillApproved(wallet, row.address).catch(() => known?.ok ?? true);
  stillApproved.set(id, { at: Date.now(), ok });
  // Removed on Hyperliquid's own site: it is forgotten here, so turning trading on again starts afresh.
  if (!ok) await getStores().tradingKeys.drop(tradingKeyId(accountId, wallet));
  return ok;
}

export async function GET(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  const params = new URL(request.url).searchParams;
  const wallet = params.get("wallet");
  if (!isEvmAddress(wallet)) return NextResponse.json({ error: "Choose an EVM wallet." }, { status: 400, headers: NO_STORE });
  const limit = await hitRateLimit(`live-perps-read:${account.id}`, 120, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: NO_STORE });
  try {
    const [markets, state, isReady, pnl] = await Promise.all([
      getMarkets().then(byName),
      readLive(wallet),
      ready(account.id, wallet),
      params.get("pnl") === "1" ? readPerpPnl(wallet).catch(() => null) : Promise.resolve(undefined),
    ]);
    return NextResponse.json({ account: liveView(state.summary, state.orders, state.fills, markets), ready: isReady, available: secretFromEnv() !== null, ...(pnl !== undefined && { pnl }) }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "Hyperliquid can't be reached right now. Try again in a moment." }, { status: 502, headers: NO_STORE });
  }
}

export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  const limit = await hitRateLimit(`live-perps:${account.id}`, 30, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many orders. Try again in a moment." }, { status: 429, headers: { ...NO_STORE, "retry-after": String(limit.resetSeconds) } });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const wallet = body?.wallet;
  if (!isEvmAddress(wallet)) return NextResponse.json({ error: "Choose an EVM wallet." }, { status: 400, headers: NO_STORE });
  const action = parseAction(body);
  if (!action) return NextResponse.json({ error: "That order isn't complete." }, { status: 400, headers: NO_STORE });
  const key = await tradingKeyFor(account.id, wallet);
  if (!key) return NextResponse.json({ error: "Turn on trading for this wallet first." }, { status: 409, headers: NO_STORE });
  try {
    const markets = byName(await getMarkets());
    const r = await runLiveAction(action, await readLive(wallet), markets, exchangeWith(key.privateKey), wallet);
    // The account as it is after the order (Hyperliquid answers once it has filled).
    const after = await readLive(wallet).then((s) => liveView(s.summary, s.orders, s.fills, markets)).catch(() => null);
    if (!r.ok) return NextResponse.json({ error: r.error, account: after }, { status: 400, headers: NO_STORE });
    return NextResponse.json({ account: after, note: r.note ?? null }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "Hyperliquid can't be reached right now. Nothing was placed unless your positions show it." }, { status: 502, headers: NO_STORE });
  }
}

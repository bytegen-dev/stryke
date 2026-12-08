import { NextResponse } from "next/server";
import { address, isAddress } from "@solana/kit";
import { getJupiterMarkets } from "@/lib/perps/jupiter.ts";
import { buildClose, buildOpen, isLiveMarket, LIVE_MARKETS, unrealizedUsd } from "@/lib/perps/jupiterLive.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { buildAndSimulate, liveEnabled, maxOrderUsd, readWallet } from "@/lib/server/jupiterLive.ts";

const NO_STORE = { "cache-control": "no-store" };
const SLIPPAGE = 0.01;

/**
 * Live perps on Jupiter's pool (SOL, ETH and BTC), for a Solana wallet of the signed-in person's. Real money, and experimental: it is on unless the server turns it off.
 *
 *   GET ?wallet=...   ->   { enabled, markets, tradable, positions, pending, usdc, sol, maxOrderUsd }
 *   POST { wallet, action: "open", market, side, margin, leverage }   ->   { tx, simulation, summary }
 *   POST { wallet, action: "close", market, side }                    ->   { tx, simulation, summary }
 *
 * `tx` is a transaction for the wallet to sign and send; it was run against the network first and `simulation.ok` says whether it would go through. Nothing is signed or sent
 * here. 401 not signed in, 400 an order that can't be placed, 403 live trading is off, 429 too many, 502 the network or Jupiter's prices can't be read.
 */
export async function GET(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  const wallet = new URL(request.url).searchParams.get("wallet");
  if (!wallet || !isAddress(wallet)) return NextResponse.json({ error: "Choose a Solana wallet." }, { status: 400, headers: NO_STORE });
  const limit = await hitRateLimit(`jup-live-read:${account.id}`, 60, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: NO_STORE });
  const [state, markets] = await Promise.all([readWallet(wallet), getJupiterMarkets().catch(() => null)]);
  if (!state || !markets) return NextResponse.json({ error: "Jupiter can't be reached right now. Try again in a moment." }, { status: 502, headers: NO_STORE });
  const px = new Map(markets.map((m) => [m.name, m.markPx]));
  const positions = state.positions.map((p) => ({ ...p, markPx: px.get(p.market) ?? null, unrealizedPnl: px.has(p.market) ? unrealizedUsd(p, px.get(p.market)!) : null }));
  return NextResponse.json({ enabled: liveEnabled(), markets, tradable: LIVE_MARKETS, positions, pending: state.pending, usdc: state.usdc, sol: state.sol, maxOrderUsd: maxOrderUsd() }, { headers: NO_STORE });
}

export async function POST(request: Request) {
  if (!liveEnabled()) return NextResponse.json({ error: "Live trading on Jupiter isn't available right now." }, { status: 403, headers: NO_STORE });
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const wallet = b?.wallet;
  if (typeof wallet !== "string" || !isAddress(wallet)) return NextResponse.json({ error: "Choose a Solana wallet." }, { status: 400, headers: NO_STORE });
  if (!isLiveMarket(b?.market) || (b?.side !== "long" && b?.side !== "short")) return NextResponse.json({ error: "Choose a market and a side." }, { status: 400, headers: NO_STORE });
  const limit = await hitRateLimit(`jup-live-build:${account.id}`, 20, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: NO_STORE });
  const market = b.market;
  const side = b.side;
  const markets = await getJupiterMarkets().catch(() => null);
  const price = markets?.find((m) => m.name === market)?.markPx;
  if (!price) return NextResponse.json({ error: "Jupiter's prices can't be read right now. Try again in a moment." }, { status: 502, headers: NO_STORE });
  const owner = address(wallet);
  const counter = BigInt(Date.now()) * 1000n + BigInt(Math.floor(Math.random() * 1000));

  let built;
  let summary: Record<string, number>;
  if (b.action === "open") {
    const margin = Number(b.margin);
    const leverage = Number(b.leverage);
    if (!Number.isFinite(margin) || margin < 5) return NextResponse.json({ error: "Put in at least $5." }, { status: 400, headers: NO_STORE });
    if (margin > maxOrderUsd()) return NextResponse.json({ error: `While live trading is experimental, one order can put in at most $${maxOrderUsd()}.` }, { status: 400, headers: NO_STORE });
    if (!Number.isFinite(leverage) || leverage < 2 || leverage > 250) return NextResponse.json({ error: "Leverage is 2x to 250x." }, { status: 400, headers: NO_STORE });
    const o = await buildOpen({ owner, market, side, marginUsd: Math.round(margin * 100) / 100, leverage, price, slippage: SLIPPAGE, counter });
    built = await buildAndSimulate(wallet, o.instructions);
    summary = { price, size: margin * leverage, margin, fee: margin * leverage * 0.0006 };
  } else if (b.action === "close") {
    const state = await readWallet(wallet);
    if (!state) return NextResponse.json({ error: "Jupiter can't be reached right now. Try again in a moment." }, { status: 502, headers: NO_STORE });
    const held = state.positions.find((p) => p.market === market && p.side === side);
    if (!held) return NextResponse.json({ error: "That position isn't open any more." }, { status: 400, headers: NO_STORE });
    const o = await buildClose({ owner, market, side, sizeUsd: BigInt(Math.round(held.sizeUsd * 1_000_000)), price, slippage: SLIPPAGE, counter });
    built = await buildAndSimulate(wallet, o.instructions);
    summary = { price, size: held.sizeUsd, margin: held.collateralUsd, fee: held.sizeUsd * 0.0006 };
  } else {
    return NextResponse.json({ error: "Choose what to do." }, { status: 400, headers: NO_STORE });
  }
  if (!built) return NextResponse.json({ error: "Jupiter can't be reached right now. Try again in a moment." }, { status: 502, headers: NO_STORE });
  return NextResponse.json({ ...built, summary }, { headers: NO_STORE });
}

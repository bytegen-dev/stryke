import { NextResponse } from "next/server";
import { getJupiterMarkets } from "@/lib/perps/jupiter.ts";
import type { PerpMarket } from "@/lib/perps/markets.ts";
import { closePosition, newAccount, openPosition, parseAccount, setExits, settle, viewAccount, type PaperPerpsAccount } from "@/lib/perps/paper.ts";
import { DEMO_SIGN_SECONDS, demoOrderMessage } from "@/lib/perps/demoSign.ts";
import { parseAction } from "@/lib/perps/signed.ts";
import { verifyWalletSignature } from "@/lib/auth/verify.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";
import type { WatchEvent } from "@/lib/perps/jupiterCopy.ts";
import { syncCopies } from "@/lib/server/jupiterCopy.ts";
import { getStores } from "@/lib/server/stores.ts";

const NO_STORE = { "cache-control": "no-store" };

type Step = (acc: PaperPerpsAccount, now: number, markets: Map<string, PerpMarket>) => { ok: true; acc: PaperPerpsAccount } | { ok: false; error: string };

/** The demo account's key in the store, apart from every other account and provider. */
const demoKey = (accountId: string) => `jup:${accountId}`;

async function load(accountId: string, now: number): Promise<PaperPerpsAccount> {
  const raw = await getStores().copy.getDemo(demoKey(accountId));
  try {
    return (raw ? parseAccount(JSON.parse(raw)) : null) ?? newAccount(now);
  } catch {
    return newAccount(now);
  }
}

/**
 * The signed-in person's Jupiter demo account: its own balance and positions, priced at Jupiter's prices, apart from the Hyperliquid and wallet demo accounts.
 *
 *   GET            ->   { account: AccountView, markets: PerpMarket[] }
 *   POST { action: "open" | "close" | "exits" | "reset", ... }   ->   { account, markets }   (the same actions as the other perps accounts)
 *
 * 401 not signed in, 400 an order that can't be placed (the reason is in `error`), 429 too many, 502 Jupiter's prices can't be read.
 */
async function run(request: Request, step: Step | null) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  const limit = await hitRateLimit(`jup-demo:${account.id}`, 120, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: NO_STORE });
  let list: PerpMarket[];
  try {
    list = await getJupiterMarkets();
  } catch {
    return NextResponse.json({ error: "Jupiter's prices can't be read right now. Try again in a moment." }, { status: 502, headers: NO_STORE });
  }
  const markets = new Map(list.map((m) => [m.name, m]));
  const now = Math.floor(Date.now() / 1000);
  let acc = settle(await load(account.id, now), markets, now).account;
  let events: WatchEvent[] = [];
  try {
    ({ acc, events } = await syncCopies(account.id, acc, markets, now));
  } catch {
    /* the copies are looked at again on the next read */
  }
  if (step) {
    const r = step(acc, now, markets);
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400, headers: NO_STORE });
    acc = r.acc;
  }
  await getStores().copy.putDemo(demoKey(account.id), JSON.stringify(acc));
  return NextResponse.json({ account: viewAccount(acc, markets), markets: list, events }, { headers: NO_STORE });
}

export const GET = (request: Request) => run(request, null);

/** Signed orders already used, so one can't be sent twice. */
const used = new Map<string, number>();

export async function POST(request: Request) {
  const body = (await request.json().catch(() => null)) as { auth?: { wallet?: unknown; nonce?: unknown; ts?: unknown; signature?: unknown } } | null;
  const action = parseAction(body);
  if (!action) return NextResponse.json({ error: "Choose what to do." }, { status: 400, headers: NO_STORE });
  // A demo order is confirmed by the wallet, as orders on the other demo account are: it signs a message naming this exact order.
  const { wallet, nonce, ts, signature } = body?.auth ?? {};
  const now = Math.floor(Date.now() / 1000);
  if (typeof wallet !== "string" || typeof nonce !== "string" || typeof ts !== "number" || typeof signature !== "string" || nonce.length > 64) return NextResponse.json({ error: "Confirm the order with your wallet." }, { status: 401, headers: NO_STORE });
  if (Math.abs(now - ts) > DEMO_SIGN_SECONDS || used.has(nonce)) return NextResponse.json({ error: "That confirmation expired. Try again." }, { status: 400, headers: NO_STORE });
  if (!verifyWalletSignature(wallet, demoOrderMessage(action, nonce, ts), signature)) return NextResponse.json({ error: "Your wallet's confirmation didn't match this order. Try again." }, { status: 401, headers: NO_STORE });
  used.set(nonce, now);
  for (const [k, at] of used) if (now - at > DEMO_SIGN_SECONDS * 2) used.delete(k);
  return run(request, (acc, now, markets) => {
    if (action.action === "open") {
      const r = openPosition(acc, action, markets.get(action.market), now);
      return r.ok ? { ok: true, acc: r.value.account } : r;
    }
    if (action.action === "close") {
      const p = acc.positions.find((x) => x.id === action.id);
      const r = closePosition(acc, action.id, action.fraction, p ? markets.get(p.market) : undefined, now);
      return r.ok ? { ok: true, acc: r.value } : r;
    }
    if (action.action === "exits") {
      const r = setExits(acc, action.id, { stopPx: action.stopPx, trims: action.trims });
      return r.ok ? { ok: true, acc: r.value } : r;
    }
    return { ok: true, acc: newAccount(now) };
  });
}

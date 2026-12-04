import { NextResponse } from "next/server";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { recoverMessageAddress } from "viem";
import { checkSigned, isEvmAddress, ledgerKey } from "@/lib/perps/signed.ts";
import { getStores } from "@/lib/server/stores.ts";
import { parseAction, runPaperPerps } from "@/lib/server/paperPerps.ts";

const NO_STORE = { "cache-control": "no-store" };

/**
 * The signed-in account's paper perps: practice with leverage on Hyperliquid's real prices, with paper USDC kept on this server. Nothing goes to Hyperliquid.
 *
 * Each of the person's EVM wallets has its own paper perps account, named by `?wallet=0x...` on a read and `wallet` in an action. An action for a wallet is signed by it:
 * the body also carries `time`, `nonce` and `signature` over the message `perpMessage` builds (see lib/perps/signed.ts). The account from before accounts were per wallet
 * moves to the first wallet that asks for its own. A login with no EVM wallet (a wallet extension) keeps that one account, unsigned, until it has one.
 *
 *   GET [?wallet=0x...]                                                        ->   { account: AccountView }, settled to now (funding, stops, take-profits, liquidation)
 *   POST { action: "open", market, side, margin, leverage, stopPx?, trims? }   ->   { account }
 *   POST { action: "close", id, fraction }                                     ->   { account }
 *   POST { action: "exits", id, stopPx?, trims? }                              ->   { account }   (null removes)
 *   POST { action: "reset" }                                                   ->   { account }   (back to the starting paper USDC)
 *
 * 401 not signed in or a signature that is missing, old, used before or not the wallet's, 400 an order that can't be placed (the reason is in `error`, with the account as it is), 429 too many, 502 Hyperliquid's prices are unavailable.
 */
/** The key of the account asked for: the wallet's own, moving the account from before to it the first time a wallet asks. */
async function keyFor(accountId: string, wallet: string | null): Promise<string> {
  if (!wallet) return accountId;
  const key = ledgerKey(accountId, wallet);
  await getStores().paperPerps.move(accountId, key).catch(() => false);
  return key;
}

export async function GET(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const asked = new URL(request.url).searchParams.get("wallet");
  if (asked !== null && !isEvmAddress(asked)) return NextResponse.json({ error: "That isn't an EVM wallet address." }, { status: 400, headers: NO_STORE });
  try {
    const r = await runPaperPerps(await keyFor(account.id, asked));
    return NextResponse.json({ account: r.view }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "Prices are unavailable right now. Try again in a moment." }, { status: 502, headers: NO_STORE });
  }
}

export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const limit = await hitRateLimit(`paper-perps:${account.id}`, 60, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many orders. Try again in a moment." }, { status: 429, headers: { ...NO_STORE, "retry-after": String(limit.resetSeconds) } });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  let key = account.id;
  let action = parseAction(body);
  let nonce: string | undefined;
  if (body && body.wallet !== undefined) {
    const signed = await checkSigned(body, Math.floor(Date.now() / 1000), (message, signature) => recoverMessageAddress({ message, signature }));
    if (!signed.ok) return NextResponse.json({ error: signed.error }, { status: 401, headers: NO_STORE });
    action = signed.action;
    nonce = signed.nonce;
    key = await keyFor(account.id, signed.wallet);
  }
  if (!action) return NextResponse.json({ error: "That order isn't complete." }, { status: 400, headers: NO_STORE });
  try {
    const r = await runPaperPerps(key, action, nonce);
    if (!r.ok) return NextResponse.json({ error: r.error, account: r.view }, { status: 400, headers: NO_STORE });
    return NextResponse.json({ account: r.view }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "Prices are unavailable right now. Try again in a moment." }, { status: 502, headers: NO_STORE });
  }
}

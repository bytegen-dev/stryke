import { NextResponse } from "next/server";
import { verifyTypedData, type Hex } from "viem";
import { HYPERLIQUID_EXCHANGE_URL, parseExchange, toHlSignature, withdraw, WITHDRAW_FEE_USDC } from "@/lib/perps/hyperliquid.ts";
import { isEvmAddress } from "@/lib/perps/signed.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";

const NO_STORE = { "cache-control": "no-store" };

/**
 * Withdrawing USDC from a wallet's Hyperliquid account back to the same wallet on Arbitrum, signed by the wallet itself (a trading key can't). Hyperliquid takes
 * WITHDRAW_FEE_USDC and sends the rest in a few minutes.
 *
 *   POST { wallet, amount: "25", time, signature }   ->   { ok: true }
 *
 * 401 not signed in or not the wallet's signature, 400 a bad amount or Hyperliquid refused it (its reason in `error`), 429 too many, 502 Hyperliquid can't be reached.
 */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  const limit = await hitRateLimit(`live-perps-withdraw:${account.id}`, 6, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many tries. Try again in a moment." }, { status: 429, headers: NO_STORE });
  const body = (await request.json().catch(() => null)) as { wallet?: unknown; amount?: unknown; time?: unknown; signature?: unknown } | null;
  const wallet = body?.wallet;
  if (!isEvmAddress(wallet)) return NextResponse.json({ error: "Choose an EVM wallet." }, { status: 400, headers: NO_STORE });
  const amount = typeof body?.amount === "string" && /^\d+(\.\d{1,6})?$/.test(body.amount) ? body.amount : null;
  if (!amount || Number(amount) <= WITHDRAW_FEE_USDC) return NextResponse.json({ error: `Withdraw more than the $${WITHDRAW_FEE_USDC} fee.` }, { status: 400, headers: NO_STORE });
  const time = typeof body?.time === "number" && Number.isSafeInteger(body.time) ? body.time : null;
  if (time === null || Math.abs(Date.now() - time) > 10 * 60_000) return NextResponse.json({ error: "That withdrawal is too old. Try again." }, { status: 400, headers: NO_STORE });
  if (typeof body?.signature !== "string" || !/^0x[0-9a-fA-F]{130}$/.test(body.signature)) return NextResponse.json({ error: "That signature isn't valid." }, { status: 401, headers: NO_STORE });

  // Always to the wallet itself: nothing here can send it anywhere else.
  const { action, typedData } = withdraw(wallet, amount, time);
  const signature = body.signature as Hex;
  const valid = await verifyTypedData({ address: wallet as Hex, ...typedData, signature } as Parameters<typeof verifyTypedData>[0]).catch(() => false);
  if (!valid) return NextResponse.json({ error: "That signature isn't this wallet's." }, { status: 401, headers: NO_STORE });
  try {
    const res = await fetch(HYPERLIQUID_EXCHANGE_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, nonce: time, signature: toHlSignature(signature), vaultAddress: null }), signal: AbortSignal.timeout(10_000) });
    const r = parseExchange(await res.json().catch(() => null));
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400, headers: NO_STORE });
    return NextResponse.json({ ok: true }, { headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "Hyperliquid can't be reached right now. Try again in a moment." }, { status: 502, headers: NO_STORE });
  }
}

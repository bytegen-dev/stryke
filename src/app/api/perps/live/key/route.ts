import { NextResponse } from "next/server";
import { verifyTypedData, type Hex } from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { seal, secretFromEnv } from "@/lib/agent/secret.ts";
import { tradingKeyId } from "@/lib/perps/agents.ts";
import { approveAgent, HYPERLIQUID_EXCHANGE_URL, parseExchange, toHlSignature } from "@/lib/perps/hyperliquid.ts";
import { isEvmAddress } from "@/lib/perps/signed.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { getStores } from "@/lib/server/stores.ts";

const NO_STORE = { "cache-control": "no-store" };

/**
 * Turning on live trading for a wallet: a trading key is made here and the wallet approves it on Hyperliquid, once. The key can then place and cancel orders for the wallet
 * without asking each time, but can never withdraw; it is kept sealed. Approving again replaces the key (Hyperliquid keeps one per name).
 *
 *   POST { wallet, step: "start" }                          ->   { agentAddress, nonce }   what the wallet signs: approveAgent(agentAddress, nonce)
 *   POST { wallet, step: "approve", nonce, signature }      ->   { ok: true }              checked, sent to Hyperliquid, and the key kept as approved
 *
 * 401 not signed in or a signature that isn't the wallet's, 400 Hyperliquid refused it (its reason in `error`, often that the wallet has never deposited), 409 no key
 * started, 429 too many, 503 this server can't keep keys.
 */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  const secret = secretFromEnv();
  if (!secret) return NextResponse.json({ error: "Live trading isn't available right now." }, { status: 503, headers: NO_STORE });
  const limit = await hitRateLimit(`live-perps-key:${account.id}`, 10, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many tries. Try again in a moment." }, { status: 429, headers: NO_STORE });
  const body = (await request.json().catch(() => null)) as { wallet?: unknown; step?: unknown; nonce?: unknown; signature?: unknown } | null;
  const wallet = body?.wallet;
  if (!isEvmAddress(wallet)) return NextResponse.json({ error: "Choose an EVM wallet." }, { status: 400, headers: NO_STORE });
  const id = tradingKeyId(account.id, wallet);
  const keys = getStores().tradingKeys;

  if (body?.step === "start") {
    const privateKey = generatePrivateKey();
    const agentAddress = privateKeyToAccount(privateKey).address;
    await keys.put(id, { address: agentAddress, sealed: seal(privateKey, secret) });
    return NextResponse.json({ agentAddress, nonce: Date.now() }, { headers: NO_STORE });
  }

  if (body?.step !== "approve") return NextResponse.json({ error: "Say which step." }, { status: 400, headers: NO_STORE });
  const nonce = typeof body.nonce === "number" && Number.isSafeInteger(body.nonce) ? body.nonce : null;
  if (nonce === null || Math.abs(Date.now() - nonce) > 10 * 60_000) return NextResponse.json({ error: "That approval is too old. Turn on trading again." }, { status: 400, headers: NO_STORE });
  if (typeof body.signature !== "string" || !/^0x[0-9a-fA-F]{130}$/.test(body.signature)) return NextResponse.json({ error: "That signature isn't valid." }, { status: 401, headers: NO_STORE });
  const row = await keys.get(id);
  if (!row) return NextResponse.json({ error: "Turn on trading again." }, { status: 409, headers: NO_STORE });

  const { action, typedData } = approveAgent(row.address, nonce);
  const signature = body.signature as Hex;
  const valid = await verifyTypedData({ address: wallet as Hex, ...typedData, signature } as Parameters<typeof verifyTypedData>[0]).catch(() => false);
  if (!valid) return NextResponse.json({ error: "That signature isn't this wallet's." }, { status: 401, headers: NO_STORE });

  try {
    const res = await fetch(HYPERLIQUID_EXCHANGE_URL, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action, nonce, signature: toHlSignature(signature), vaultAddress: null }), signal: AbortSignal.timeout(10_000) });
    const r = parseExchange(await res.json().catch(() => null));
    if (!r.ok) {
      const never = /does not exist/i.test(r.error);
      return NextResponse.json({ error: never ? "This wallet has no Hyperliquid account yet. Deposit USDC first, then turn on trading." : r.error }, { status: 400, headers: NO_STORE });
    }
  } catch {
    return NextResponse.json({ error: "Hyperliquid can't be reached right now. Try again in a moment." }, { status: 502, headers: NO_STORE });
  }
  if (!(await keys.approve(id, row.address))) return NextResponse.json({ error: "Turn on trading again." }, { status: 409, headers: NO_STORE });
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}

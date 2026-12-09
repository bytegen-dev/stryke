import { NextResponse } from "next/server";
import { seal, secretFromEnv } from "@/lib/agent/secret.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { netOf, strikeCall, strikeKeyId } from "@/lib/server/strike.ts";
import { getStores } from "@/lib/server/stores.ts";
import { generateApiWallet } from "@/lib/strike/sign.ts";

const NO_STORE = { "cache-control": "no-store" };

/**
 * Connecting a Strike account for trading. The API wallet (an Ed25519 key that can trade but never withdraw) is made here and kept sealed; the person registers its public key
 * on Strike's own API Wallets page, then checks the connection.
 *
 *   (every call takes net: "testnet" for the demo, in the body or as ?net=)
 *   GET                         ->   { state: "none" | "pending" | "ready", publicKey? }
 *   POST { step: "start" }      ->   { publicKey }       a new key, replacing any before it; register this on Strike
 *   POST { step: "check" }      ->   { ok: true }        asks Strike for the account with the key; marks it ready when Strike accepts it
 *   DELETE                      ->   { ok: true }        forgets the key (revoke it on Strike too)
 *
 * 401 not signed in, 409 no key or Strike doesn't accept it yet, 429 too many, 503 this server can't keep keys.
 */
export async function GET(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  const net = netOf(new URL(request.url).searchParams.get("net"));
  const row = await getStores().tradingKeys.get(strikeKeyId(account.id, net));
  return NextResponse.json(row ? { state: row.approved ? "ready" : "pending", publicKey: row.address } : { state: "none" }, { headers: NO_STORE });
}

export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  const secret = secretFromEnv();
  if (!secret) return NextResponse.json({ error: "Strike trading isn't available right now." }, { status: 503, headers: NO_STORE });
  const limit = await hitRateLimit(`strike-key:${account.id}`, 20, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many tries. Try again in a moment." }, { status: 429, headers: NO_STORE });
  const body = (await request.json().catch(() => null)) as { step?: unknown; net?: unknown } | null;
  const net = netOf(body?.net);
  const keys = getStores().tradingKeys;
  const id = strikeKeyId(account.id, net);
  if (body?.step === "start") {
    const w = generateApiWallet();
    await keys.put(id, { address: w.publicKey, sealed: seal(w.privateKey, secret) });
    return NextResponse.json({ publicKey: w.publicKey }, { headers: NO_STORE });
  }
  if (body?.step !== "check") return NextResponse.json({ error: "Say which step." }, { status: 400, headers: NO_STORE });
  const row = await keys.get(id);
  if (!row) return NextResponse.json({ error: "Connect your Strike API wallet first." }, { status: 409, headers: NO_STORE });
  const r = await strikeCall(account.id, "GET", "/v2/account", undefined, { allowUnregistered: true, net });
  if (!r.ok) return NextResponse.json({ error: r.status === 409 ? "Strike doesn't know this API wallet yet. Register its public key on Strike's API Wallets page, then check again." : r.error }, { status: r.status === 502 ? 502 : 409, headers: NO_STORE });
  await keys.approve(id, row.address);
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}

export async function DELETE(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  await getStores().tradingKeys.drop(strikeKeyId(account.id, netOf(new URL(request.url).searchParams.get("net"))));
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}

import { NextResponse } from "next/server";
import { chainOf, isChainId } from "@/lib/chain/chains.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";

const NO_STORE = { "cache-control": "no-store" };
/** Reads only: a wallet's coin, a token's balance, decimals and allowance (eth_call), and whether a transaction has landed. Sending is done by the person's own wallet. */
const METHODS = new Set(["eth_getBalance", "eth_call", "eth_getTransactionReceipt", "eth_blockNumber"]);

/**
 * A signed-in person's reads of an EVM chain, through Alchemy, so the key stays on the server.
 *
 *   POST { chain, method, params }   ->   the JSON-RPC answer
 *
 * 401 not signed in, 400 a chain or method that is not offered, 429 too many, 502 the chain could not be reached.
 */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const limit = await hitRateLimit(`evm-rpc:${account.id}`, 240, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: { ...NO_STORE, "retry-after": String(limit.resetSeconds) } });
  const body = (await request.json().catch(() => null)) as { chain?: unknown; method?: unknown; params?: unknown } | null;
  const key = (process.env.ALCHEMY_API_KEY ?? "").trim();
  if (!body || !isChainId(body.chain) || typeof body.method !== "string" || !METHODS.has(body.method) || !Array.isArray(body.params) || JSON.stringify(body.params).length > 4_096) {
    return NextResponse.json({ error: "Unsupported request." }, { status: 400, headers: NO_STORE });
  }
  const chain = chainOf(body.chain);
  const url = chain.alchemyNetwork ? (key ? `https://${chain.alchemyNetwork}.g.alchemy.com/v2/${encodeURIComponent(key)}` : null) : (chain.rpcUrl ?? null);
  if (chain.kind !== "evm" || !url) return NextResponse.json({ error: `${chain.label} can't be read right now.` }, { status: 502, headers: NO_STORE });
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: body.method, params: body.params }),
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) return NextResponse.json({ error: `${chain.label} couldn't be reached.` }, { status: 502, headers: NO_STORE });
    return new Response(await res.text(), { status: 200, headers: { ...NO_STORE, "content-type": "application/json" } });
  } catch {
    return NextResponse.json({ error: `${chain.label} couldn't be reached.` }, { status: 502, headers: NO_STORE });
  }
}

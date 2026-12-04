import { NextResponse } from "next/server";
import { chainOf, isChainId } from "@/lib/chain/chains.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";

const NO_STORE = { "cache-control": "no-store" };
const KYBER = "https://aggregator-api.kyberswap.com";
const HEADERS = { "x-client-id": "stryke", accept: "application/json" };
const ADDRESS = /^0x[0-9a-fA-F]{40}$/;

/**
 * Prices and builds a swap on an EVM chain through KyberSwap's aggregator, which looks across the chain's exchanges for the best route. The transaction it builds is
 * sent by the person's own wallet, which shows it to them first; nothing here holds a key or sends anything.
 *
 *   POST { step: "quote", chain, tokenIn, tokenOut, amountIn }                            ->   { route, routerAddress, amountOut, amountInUsd, amountOutUsd, gasUsd }
 *   POST { step: "build", chain, route, sender, slippageBps }                             ->   { to, data, value, amountOut }
 *
 * 401 not signed in, 400 a request that can't be priced, 404 no route, 429 too many, 502 the aggregator is unavailable.
 */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const limit = await hitRateLimit(`evm-swap:${account.id}`, 60, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: { ...NO_STORE, "retry-after": String(limit.resetSeconds) } });
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b || !isChainId(b.chain)) return NextResponse.json({ error: "That chain isn't supported." }, { status: 400, headers: NO_STORE });
  const chain = chainOf(b.chain);
  if (!chain.kyber) return NextResponse.json({ error: `Trading isn't available on ${chain.label} yet.` }, { status: 400, headers: NO_STORE });
  try {
    if (b.step === "quote") {
      if (typeof b.tokenIn !== "string" || !ADDRESS.test(b.tokenIn) || typeof b.tokenOut !== "string" || !ADDRESS.test(b.tokenOut) || typeof b.amountIn !== "string" || !/^[1-9][0-9]{0,77}$/.test(b.amountIn)) {
        return NextResponse.json({ error: "That amount can't be priced." }, { status: 400, headers: NO_STORE });
      }
      const url = `${KYBER}/${chain.kyber}/api/v1/routes?tokenIn=${b.tokenIn}&tokenOut=${b.tokenOut}&amountIn=${b.amountIn}&gasInclude=true`;
      const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(12_000) });
      const j = (await res.json().catch(() => null)) as { code?: number; data?: { routeSummary?: Record<string, unknown>; routerAddress?: string } } | null;
      const route = j?.data?.routeSummary;
      if (!res.ok || j?.code !== 0 || !route) return NextResponse.json({ error: "No route was found for this trade. Try a smaller amount." }, { status: 404, headers: NO_STORE });
      return NextResponse.json({ route, routerAddress: j.data?.routerAddress, amountOut: String(route.amountOut ?? "0"), amountInUsd: Number(route.amountInUsd) || null, amountOutUsd: Number(route.amountOutUsd) || null, gasUsd: Number(route.gasUsd) || null }, { headers: NO_STORE });
    }
    if (b.step === "build") {
      const slippage = typeof b.slippageBps === "number" && b.slippageBps >= 1 && b.slippageBps <= 2_000 ? Math.round(b.slippageBps) : null;
      if (!b.route || typeof b.route !== "object" || typeof b.sender !== "string" || !ADDRESS.test(b.sender) || slippage === null) return NextResponse.json({ error: "That trade can't be built." }, { status: 400, headers: NO_STORE });
      const res = await fetch(`${KYBER}/${chain.kyber}/api/v1/route/build`, {
        method: "POST",
        headers: { ...HEADERS, "content-type": "application/json" },
        body: JSON.stringify({ routeSummary: b.route, sender: b.sender, recipient: b.sender, slippageTolerance: slippage }),
        signal: AbortSignal.timeout(12_000),
      });
      const j = (await res.json().catch(() => null)) as { code?: number; message?: string; data?: { data?: string; routerAddress?: string; transactionValue?: string; amountOut?: string } } | null;
      const d = j?.data;
      if (!res.ok || j?.code !== 0 || !d?.data || !d.routerAddress || !ADDRESS.test(d.routerAddress)) return NextResponse.json({ error: "The price moved. Get a new quote and try again." }, { status: 409, headers: NO_STORE });
      return NextResponse.json({ to: d.routerAddress, data: d.data, value: d.transactionValue ?? "0", amountOut: d.amountOut ?? "0" }, { headers: NO_STORE });
    }
    return NextResponse.json({ error: "Unsupported request." }, { status: 400, headers: NO_STORE });
  } catch {
    return NextResponse.json({ error: "Trading is unavailable right now. Try again in a moment." }, { status: 502, headers: NO_STORE });
  }
}

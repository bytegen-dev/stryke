import { solanaRpc } from "../chain/solanaRpc.ts";

/**
 * The honeypot test for a Solana coin: a sale by one of its own holders, built by Jupiter and run by the network without being signed or sent, so nothing moves. One
 * sale that runs is proof the coin could be sold just then. "failed" takes two holders whose sales did not run and none that did; anything less says nothing.
 */
export type SellTest = "sold" | "failed";

const SOL = "So11111111111111111111111111111111111111112";
/** An ordinary wallet belongs to the system program. A pool's or a program's account cannot sign a sale. */
const SYSTEM = "11111111111111111111111111111111";
/** A holder needs this much SOL (in lamports) for the sale to pay its fee and open an account for what it gets. */
const MIN_LAMPORTS = 20_000_000;
const HOLDERS_TRIED = 3;
/** No new holder is tried after this long, so the page's shield is not left waiting on a slow data source. */
const BUDGET_MS = 10_000;
/** Loose, so a price that moves between the quote and the run does not read as a blocked sale. */
const SLIPPAGE_BPS = 5_000;

export interface SellDeps {
  rpc: <T>(method: string, params: unknown[]) => Promise<T | null>;
  fetch: typeof fetch;
}

const live: SellDeps = { rpc: (method, params) => solanaRpc("mainnet", method, params, 8_000), fetch: (url, init) => fetch(url, init) };

type Parsed = { data?: { parsed?: { info?: { owner?: string } } } } | null;

export async function testSell(mint: string, deps: SellDeps = live): Promise<SellTest | null> {
  const key = process.env.JUPITER_API_KEY;
  const jupiter = key ? "https://api.jup.ag/swap/v1" : "https://lite-api.jup.ag/swap/v1";
  const headers: Record<string, string> = { "content-type": "application/json", ...(key ? { "x-api-key": key } : {}) };
  const ask = async <T>(path: string, body?: unknown): Promise<T | null> => {
    const res = await deps.fetch(`${jupiter}${path}`, { method: body ? "POST" : "GET", headers, body: body ? JSON.stringify(body) : undefined, cache: "no-store", signal: AbortSignal.timeout(8_000) });
    return res.ok ? ((await res.json()) as T) : null;
  };
  try {
    const largest = await deps.rpc<{ value: { address: string; amount: string }[] }>("getTokenLargestAccounts", [mint]);
    const accounts = (largest?.value ?? []).filter((a) => a.amount !== "0");
    if (!accounts.length) return null;
    const held = await deps.rpc<{ value: Parsed[] }>("getMultipleAccounts", [accounts.map((a) => a.address), { encoding: "jsonParsed" }]);
    const holders = accounts.map((a, i) => ({ amount: BigInt(a.amount), owner: held?.value[i]?.data?.parsed?.info?.owner })).filter((h): h is { amount: bigint; owner: string } => !!h.owner);
    if (!holders.length) return null;
    const wallets = await deps.rpc<{ value: ({ owner: string; lamports: number } | null)[] }>("getMultipleAccounts", [holders.map((h) => h.owner), { encoding: "base64", dataSlice: { offset: 0, length: 0 } }]);
    const able = holders.filter((_, i) => wallets?.value[i]?.owner === SYSTEM && wallets.value[i]!.lamports >= MIN_LAMPORTS).slice(0, HOLDERS_TRIED);
    let failed = 0;
    const stop = Date.now() + BUDGET_MS;
    for (const holder of able) {
      if (Date.now() > stop) break;
      // A small part of what they hold, so the size of the sale is not what stops it.
      const amount = holder.amount / BigInt(100) || holder.amount;
      const quote = await ask<{ outAmount?: string }>(`/quote?inputMint=${mint}&outputMint=${SOL}&amount=${amount}&slippageBps=${SLIPPAGE_BPS}`);
      if (!quote?.outAmount) continue;
      const built = await ask<{ swapTransaction?: string }>("/swap", { quoteResponse: quote, userPublicKey: holder.owner, wrapAndUnwrapSol: true });
      if (!built?.swapTransaction) continue;
      const run = await deps.rpc<{ value: { err: unknown } }>("simulateTransaction", [built.swapTransaction, { encoding: "base64", sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed" }]);
      if (!run) continue;
      if (run.value.err === null) return "sold";
      failed++;
    }
    return failed >= 2 ? "failed" : null;
  } catch {
    return null;
  }
}

/**
 * Plain Solana RPC: balances, the newest signature of a wallet, accounts, sending a transaction. Any Solana node answers these, so they do not go to Helius, whose credits
 * are kept for what only it gives (a wallet's parsed trade history, token metadata). Each network has a list of places to ask, tried in order until one answers:
 *
 *   mainnet   SOLANA_RPC_URL, then Alchemy (ALCHEMY_API_KEY), then Helius's plain RPC (HELIUS_API_KEY), then the public endpoint
 *   devnet    PAPER_RPC_URL alone when set (a local validator, say); otherwise Alchemy, then the public endpoint. Never Helius.
 */

export type SolanaCluster = "mainnet" | "devnet";

const PUBLIC: Record<SolanaCluster, string> = { mainnet: "https://api.mainnet-beta.solana.com", devnet: "https://api.devnet.solana.com" };

/** Where to ask, best first. */
export function solanaEndpoints(cluster: SolanaCluster): string[] {
  const alchemy = process.env.ALCHEMY_API_KEY;
  if (cluster === "devnet") {
    if (process.env.PAPER_RPC_URL) return [process.env.PAPER_RPC_URL];
    return [alchemy ? `https://solana-devnet.g.alchemy.com/v2/${encodeURIComponent(alchemy)}` : null, PUBLIC.devnet].filter((u): u is string => !!u);
  }
  const helius = process.env.HELIUS_API_KEY;
  return [
    process.env.SOLANA_RPC_URL || null,
    alchemy ? `https://solana-mainnet.g.alchemy.com/v2/${encodeURIComponent(alchemy)}` : null,
    helius ? `https://mainnet.helius-rpc.com/?api-key=${encodeURIComponent(helius)}` : null,
    PUBLIC.mainnet,
  ].filter((u): u is string => !!u);
}

/**
 * Where to ask for a scan of a program's accounts (getProgramAccounts). Alchemy's free plan refuses these with a 400, so on devnet a scan goes to PAPER_RPC_URL when set and
 * otherwise to the public endpoint, which answers a scan with strict filters; mainnet keeps its first place.
 */
export const solanaScanEndpoint = (cluster: SolanaCluster): string => (cluster === "devnet" ? process.env.PAPER_RPC_URL || PUBLIC.devnet : solanaEndpoint(cluster));

/** The first place to ask, for a client that takes one address (the paper relayer's kit RPC). */
export const solanaEndpoint = (cluster: SolanaCluster): string => solanaEndpoints(cluster)[0];

/**
 * Sends one raw JSON-RPC body, trying each place in turn while one is busy, out of credits or down. Returns the first good answer, or the last refusal's status (429 when
 * every place was busy) so the caller can say which it was.
 */
export async function solanaRpcRaw(cluster: SolanaCluster, body: string, timeoutMs = 8_000): Promise<{ ok: true; text: string } | { ok: false; status: number }> {
  let status = 502;
  for (const url of solanaEndpoints(cluster)) {
    try {
      const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body, cache: "no-store", signal: AbortSignal.timeout(timeoutMs) });
      if (res.ok) return { ok: true, text: await res.text() };
      status = res.status;
    } catch {
      status = 502;
    }
  }
  return { ok: false, status };
}

/** One call's `result`, or null when no place could answer (or the node returned an error). */
export async function solanaRpc<T>(cluster: SolanaCluster, method: string, params: unknown[], timeoutMs = 8_000): Promise<T | null> {
  const r = await solanaRpcRaw(cluster, JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), timeoutMs);
  if (!r.ok) return null;
  try {
    const j = JSON.parse(r.text) as { result?: T; error?: unknown };
    return j.error || j.result === undefined ? null : j.result;
  } catch {
    return null;
  }
}

/** The newest transaction signature of a wallet (confirmed, the same as the history read), or null when it could not be read or there is none. */
export async function newestSignature(wallet: string, timeoutMs = 6_000): Promise<string | null> {
  const list = await solanaRpc<{ signature?: unknown }[]>("mainnet", "getSignaturesForAddress", [wallet, { limit: 1, commitment: "confirmed" }], timeoutMs);
  const sig = Array.isArray(list) ? list[0]?.signature : undefined;
  return typeof sig === "string" ? sig : null;
}

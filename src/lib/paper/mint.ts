import { decimalsFromMintAccount } from "./price.ts";

const PUBLIC_RPC = "https://api.mainnet-beta.solana.com";

/** A token's decimals never change, so once read they are kept for as long as the server runs. */
const known = new Map<string, number>();

async function readDecimals(url: string, mint: string, fetcher: typeof fetch): Promise<number | null> {
  const res = await fetcher(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAccountInfo", params: [mint, { encoding: "base64", commitment: "confirmed" }] }),
    signal: AbortSignal.timeout(8_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error("The token could not be read.");
  const j = (await res.json().catch(() => ({}))) as { result?: { value?: { data?: [string, string] } | null } };
  return decimalsFromMintAccount(j.result?.value?.data?.[0]);
}

/**
 * A mainnet token's decimals, read from its mint account. Null when the account is missing or is not a token mint. Server only: it uses the app's RPC key. An answer is kept (they
 * never change), so a price asked again and again costs the key one read; and when the key's provider refuses (its usage limit is reached, say) the public RPC is asked instead.
 */
export async function mainnetDecimals(mint: string, fetcher: typeof fetch = fetch): Promise<number | null> {
  const cached = known.get(mint);
  if (cached !== undefined) return cached;
  const key = process.env.HELIUS_API_KEY;
  const urls = key ? [`https://mainnet.helius-rpc.com/?api-key=${encodeURIComponent(key)}`, PUBLIC_RPC] : [PUBLIC_RPC];
  let failure: unknown = null;
  for (const url of urls) {
    try {
      const decimals = await readDecimals(url, mint, fetcher);
      if (decimals !== null) known.set(mint, decimals);
      return decimals;
    } catch (e) {
      failure = e;
    }
  }
  throw failure instanceof Error ? failure : new Error("The token could not be read.");
}

/** Forgets what was kept (for tests). */
export const forgetDecimals = () => known.clear();

/**
 * An EVM token's decimals, from its `decimals()` on its own chain, through the app's Alchemy key. Null when the address answers nothing usable (not a token). Server only.
 * Kept once read, like a Solana mint's.
 */
export async function evmDecimals(chain: { id: string; label: string; alchemyNetwork?: string | null; rpcUrl?: string | null }, address: string, fetcher: typeof fetch = fetch): Promise<number | null> {
  const id = `${chain.id}:${address.toLowerCase()}`;
  const cached = known.get(id);
  if (cached !== undefined) return cached;
  const key = (process.env.ALCHEMY_API_KEY ?? "").trim();
  // Alchemy where it serves the chain; a chain it doesn't serve (Elysium) is read from its own public node.
  const url = key && chain.alchemyNetwork ? `https://${chain.alchemyNetwork}.g.alchemy.com/v2/${encodeURIComponent(key)}` : chain.rpcUrl;
  if (!url) throw new Error(`${chain.label} can't be read right now.`);
  const res = await fetcher(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    // decimals(): 0x313ce567.
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: address, data: "0x313ce567" }, "latest"] }),
    signal: AbortSignal.timeout(8_000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error("The token could not be read.");
  const j = (await res.json().catch(() => ({}))) as { result?: string; error?: unknown };
  if (j.error || typeof j.result !== "string" || !/^0x[0-9a-f]{64}$/i.test(j.result)) return null;
  const d = Number(BigInt(j.result));
  if (!Number.isInteger(d) || d < 0 || d > 18) return null;
  known.set(id, d);
  return d;
}

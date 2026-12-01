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

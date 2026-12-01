import { decimalsFromMintAccount } from "./price.ts";

/** A mainnet token's decimals, read from its mint account. Null when the account is missing or is not a token mint. Server only: it uses the app's RPC key. */
export async function mainnetDecimals(mint: string): Promise<number | null> {
  const key = process.env.HELIUS_API_KEY;
  const url = key ? `https://mainnet.helius-rpc.com/?api-key=${encodeURIComponent(key)}` : "https://api.mainnet-beta.solana.com";
  const res = await fetch(url, {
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

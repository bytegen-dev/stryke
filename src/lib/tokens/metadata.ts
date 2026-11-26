import { httpsUrl } from "./search.ts";
import type { TokenBrief } from "./batch.ts";

/** One answer of Helius's `getAssetBatch`: for each token, the name, ticker and picture its own metadata gives. A token it does not know comes back null. */
export interface HeliusAsset {
  id?: string;
  content?: { metadata?: { name?: unknown; symbol?: unknown }; links?: { image?: unknown }; files?: { uri?: unknown; cdn_uri?: unknown }[] };
}

const clip = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");

/** Briefs from token metadata, for tokens that have no trading pool (so DexScreener knows nothing of them): a name, ticker and picture, and no price. */
export function briefsFromAssets(assets: (HeliusAsset | null)[] | null | undefined): Record<string, TokenBrief> {
  const out: Record<string, TokenBrief> = {};
  for (const a of assets ?? []) {
    if (!a?.id) continue;
    const name = clip(a.content?.metadata?.name, 60);
    const symbol = clip(a.content?.metadata?.symbol, 20);
    if (!name && !symbol) continue;
    const logo = httpsUrl(a.content?.links?.image) ?? httpsUrl(a.content?.files?.[0]?.cdn_uri) ?? httpsUrl(a.content?.files?.[0]?.uri);
    out[a.id] = { name: name || symbol, symbol, logo, priceUsd: null, marketCap: null, change24h: null, liquidityUsd: 0, pool: null };
  }
  return out;
}

/** Asks Helius for the metadata of tokens. Null when it cannot be reached; the caller simply has no names for them then. */
export async function fetchAssets(mints: string[], apiKey: string, timeoutMs = 8_000): Promise<(HeliusAsset | null)[] | null> {
  if (mints.length === 0) return [];
  try {
    const res = await fetch(`https://mainnet.helius-rpc.com/?api-key=${encodeURIComponent(apiKey)}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAssetBatch", params: { ids: mints } }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!res.ok) return null;
    const j = (await res.json()) as { result?: (HeliusAsset | null)[] };
    return Array.isArray(j.result) ? j.result : null;
  } catch {
    return null;
  }
}

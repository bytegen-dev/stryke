import { resolvesPublic } from "../agent/endpoint.ts";
import { httpsUrl } from "./search.ts";
import type { TokenBrief } from "./batch.ts";

/** One answer of Helius's `getAssetBatch`: for each token, the name, ticker and picture its own metadata gives. A token it does not know comes back null. */
export interface HeliusAsset {
  id?: string;
  content?: { json_uri?: unknown; metadata?: { name?: unknown; symbol?: unknown; description?: unknown }; links?: { image?: unknown }; files?: { uri?: unknown; cdn_uri?: unknown }[] };
  creators?: { address?: unknown; verified?: unknown }[];
  /** For a fungible token: its supply and who can still create or freeze it, as the provider read them from the chain. */
  token_info?: { supply?: unknown; token_program?: unknown; mint_authority?: unknown; freeze_authority?: unknown } | null;
  /** The Token-2022 extensions on the token, by name. */
  mint_extensions?: unknown;
}

const clip = (v: unknown, n: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");

/** Where an image or a metadata file can be fetched from: an https address as it is, and an ipfs:// or ar:// one through a public gateway. Anything else is null. */
export function webUrl(u: unknown): string | null {
  if (typeof u !== "string") return null;
  const v = u.trim();
  const ipfs = /^ipfs:\/\/(?:ipfs\/)?([A-Za-z0-9]{20,}[^\s]*)$/i.exec(v);
  if (ipfs) return `https://ipfs.io/ipfs/${ipfs[1]}`;
  const ar = /^ar:\/\/([A-Za-z0-9_-]{20,}[^\s]*)$/i.exec(v);
  if (ar) return `https://arweave.net/${ar[1]}`;
  return httpsUrl(v);
}

/** The pictures a token's metadata offers, best first and without repeats: the picture the metadata names, then Helius's fast copy, then the file itself. */
export function imageCandidates(a: HeliusAsset | null | undefined, extra: unknown[] = []): string[] {
  const c = a?.content;
  const all = [c?.links?.image, ...(c?.files ?? []).flatMap((f) => [f.cdn_uri, f.uri]), ...extra].map(webUrl).filter((x): x is string => x !== null);
  return [...new Set(all)].slice(0, 4);
}

/** Briefs from token metadata, for tokens that have no trading pool (so DexScreener knows nothing of them): a name, ticker and picture, and no price. */
export function briefsFromAssets(assets: (HeliusAsset | null)[] | null | undefined): Record<string, TokenBrief> {
  const out: Record<string, TokenBrief> = {};
  for (const a of assets ?? []) {
    if (!a?.id) continue;
    const name = clip(a.content?.metadata?.name, 60);
    const symbol = clip(a.content?.metadata?.symbol, 20);
    if (!name && !symbol) continue;
    const [logo = null, ...rest] = imageCandidates(a);
    out[a.id] = { name: name || symbol, symbol, logo, ...(rest.length ? { altLogos: rest } : {}), priceUsd: null, marketCap: null, change24h: null, liquidityUsd: 0, pool: null };
  }
  return out;
}

/** The name, ticker and picture in a token's off-chain metadata file (the JSON its on-chain metadata points to). Anything missing or not text is left out. */
export function readMetadataJson(raw: unknown): { name: string; symbol: string; image: string | null } {
  const j = (raw && typeof raw === "object" ? raw : {}) as { name?: unknown; symbol?: unknown; image?: unknown; properties?: { files?: { uri?: unknown }[] } };
  return { name: clip(j.name, 60), symbol: clip(j.symbol, 20), image: webUrl(j.image) ?? webUrl(j.properties?.files?.[0]?.uri) };
}

/** The most of a metadata file that is read. */
const MAX_JSON_BYTES = 200_000;

/**
 * Reads a token's metadata file from its address, for a token whose picture or name the provider did not give. The address comes from a token's own (anyone's) metadata,
 * so it is only followed when it is https (or ipfs/arweave through a gateway), when every host on the way (a redirect too) is a public one, and only for a few seconds and a
 * small size. Null when it cannot be read.
 */
export async function fetchMetadataJson(uri: unknown, timeoutMs = 3_500): Promise<ReturnType<typeof readMetadataJson> | null> {
  let url = webUrl(uri);
  const until = Date.now() + timeoutMs;
  try {
    for (let hop = 0; hop < 3 && url; hop++) {
      const u = new URL(url);
      if (!(await resolvesPublic(u.hostname))) return null;
      const res = await fetch(url, { redirect: "manual", signal: AbortSignal.timeout(Math.max(500, until - Date.now())), headers: { accept: "application/json" } });
      if (res.status >= 300 && res.status < 400) {
        const next = res.headers.get("location");
        url = next ? webUrl(new URL(next, url).toString()) : null;
        continue;
      }
      if (!res.ok || Number(res.headers.get("content-length") ?? 0) > MAX_JSON_BYTES) return null;
      const text = (await res.text()).slice(0, MAX_JSON_BYTES);
      return readMetadataJson(JSON.parse(text));
    }
  } catch {
    /* not reachable, too slow, or not JSON */
  }
  return null;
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

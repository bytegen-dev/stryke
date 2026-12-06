import { NextResponse } from "next/server";
import { hashSecret } from "@/lib/hash.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { callerIp } from "@/lib/server/auth.ts";
import { chainOf, isChainId } from "@/lib/chain/chains.ts";
import { cachedJson } from "@/lib/tokens/fetch.ts";
import { BATCH_MAX, buildBriefs } from "@/lib/tokens/batch.ts";
import { briefsFromAssets, fetchAssets, fetchMetadataJson } from "@/lib/tokens/metadata.ts";
import type { DexPair } from "@/lib/tokens/info.ts";
import { isMint } from "@/lib/tokens/search.ts";
import { parseGeckoLogos } from "@/lib/tokens/geckoLogos.ts";

/**
 * The name, ticker, picture, price and market cap of up to 30 tokens at once, for the tables. Solana unless `chain` names another.
 *
 *   GET /api/tokens/batch?mints=<mint>,<mint>[&chain=base]   ->   { tokens: { [mint]: TokenBrief } }
 *
 * A token with no trading pool gets its name, ticker and picture from its own metadata (Helius), with no price. One neither knows is missing from the answer. 400 no valid address, 429 too many, 502 the data source is unavailable.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const asked = params.get("chain") ?? "solana";
  if (!isChainId(asked)) return NextResponse.json({ error: "That chain isn't supported." }, { status: 400 });
  const chain = chainOf(asked);
  const valid = asked === "solana" ? isMint : chain.isAddress;
  const mints = [...new Set((params.get("mints") ?? "").split(",").map((m) => m.trim()).filter(valid))].slice(0, BATCH_MAX);
  if (mints.length === 0 || !chain.dexScreener) return NextResponse.json({ error: "Send at least one token address." }, { status: 400 });
  const limit = await hitRateLimit(`token-batch:${hashSecret(callerIp(request)).slice(0, 16)}`, 60, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: { "retry-after": String(limit.resetSeconds) } });
  try {
    const pairs = await cachedJson<DexPair[] | { pairs?: DexPair[] | null }>(`https://api.dexscreener.com/tokens/v1/${chain.dexScreener}/${mints.join(",")}`, 5_000);
    const tokens = buildBriefs(Array.isArray(pairs) ? pairs : pairs.pairs, mints, chain.dexScreener);
    // A token DexScreener has no picture for may have one at GeckoTerminal, on any chain it indexes. Best effort: its failing leaves the picture out, nothing more.
    const bare0 = mints.filter((m) => tokens[m] && !tokens[m].logo);
    if (chain.gecko && bare0.length > 0) {
      try {
        const g = parseGeckoLogos(await cachedJson<unknown>(`https://api.geckoterminal.com/api/v2/networks/${chain.gecko}/tokens/multi/${bare0.join(",")}`, 600_000));
        for (const m of bare0) {
          const url = g.get(m.toLowerCase());
          if (url) tokens[m].logo = url;
        }
      } catch {}
    }
    if (asked !== "solana") return NextResponse.json({ tokens }, { headers: { "cache-control": "no-store" } });
    // A token with no pool is unknown to DexScreener, and one it knows may have no picture: the token's own metadata (Helius) gives the name, ticker and picture of the first
    // and the picture of the second. If that has no picture either, the metadata file it points to is read, for a few tokens at a time.
    const apiKey = process.env.HELIUS_API_KEY;
    const missing = mints.filter((m) => !tokens[m]);
    const noLogo = mints.filter((m) => tokens[m] && !tokens[m].logo);
    if (apiKey && missing.length + noLogo.length > 0) {
      const assets = await fetchAssets([...missing, ...noLogo], apiKey);
      const found = briefsFromAssets(assets);
      for (const m of missing) if (found[m]) tokens[m] = found[m];
      for (const m of noLogo) if (found[m]?.logo) Object.assign(tokens[m], { logo: found[m].logo, ...(found[m].altLogos ? { altLogos: found[m].altLogos } : {}) });
      const uris = new Map((assets ?? []).map((a) => [a?.id, a?.content?.json_uri] as const));
      const bare = [...missing, ...noLogo].filter((m) => !tokens[m]?.logo && uris.get(m)).slice(0, 8);
      await Promise.all(
        bare.map(async (m) => {
          const meta = await fetchMetadataJson(uris.get(m));
          if (!meta) return;
          if (tokens[m]) {
            if (meta.image) tokens[m].logo = meta.image;
          } else if (meta.name || meta.symbol) {
            tokens[m] = { name: meta.name || meta.symbol, symbol: meta.symbol, logo: meta.image, priceUsd: null, marketCap: null, change24h: null, liquidityUsd: 0, pool: null };
          }
        }),
      );
    }
    return NextResponse.json({ tokens }, { headers: { "cache-control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Token details are unavailable right now." }, { status: 502 });
  }
}

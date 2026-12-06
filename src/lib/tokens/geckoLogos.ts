/**
 * Pictures from GeckoTerminal's token list, for tokens DexScreener knows no picture for. `json` is its answer for a list of tokens on one network (`tokens/multi/...`); the
 * result is by address, lower case, and leaves out its "missing" placeholder.
 */
export function parseGeckoLogos(json: unknown): Map<string, string> {
  const out = new Map<string, string>();
  const data = (json as { data?: unknown } | null)?.data;
  if (!Array.isArray(data)) return out;
  for (const t of data) {
    const a = (t as { attributes?: { address?: unknown; image_url?: unknown } })?.attributes;
    if (typeof a?.address !== "string" || typeof a.image_url !== "string") continue;
    if (/^https:\/\//.test(a.image_url) && !a.image_url.includes("missing")) out.set(a.address.toLowerCase(), a.image_url);
  }
  return out;
}

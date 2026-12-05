import { marketIcon } from "../perps/markets.ts";

/** The most a market icon may be, in bytes. Hyperliquid's are SVG files of up to a few hundred KB. */
export const MAX_ICON_BYTES = 1024 * 1024;

/** True for a perps market name as Hyperliquid writes it ("BTC", "kPEPE", "xyz:TSLA"): nothing that could reach another path or host. */
export const isMarketName = (m: unknown): m is string => typeof m === "string" && /^[A-Za-z0-9]{1,8}:?[A-Za-z0-9]{1,20}$/.test(m);

/**
 * A market's icon from Hyperliquid's own app, fetched here so the P&L card can draw it: Hyperliquid's icons are SVG files that do not allow other sites to read them, so a
 * canvas that drew one straight from there could not be saved. Only Hyperliquid's coins folder, only SVG, at most MAX_ICON_BYTES. Null when it cannot be had.
 */
export async function fetchMarketIcon(market: unknown): Promise<Uint8Array | null> {
  if (!isMarketName(market)) return null;
  const res = await fetch(marketIcon(market), { redirect: "error", signal: AbortSignal.timeout(6000), headers: { accept: "image/svg+xml" } }).catch(() => null);
  if (!res?.ok || !res.body) return null;
  if (res.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !== "image/svg+xml") return null;
  if (Number(res.headers.get("content-length") ?? 0) > MAX_ICON_BYTES) return null;
  const bytes = new Uint8Array(await res.arrayBuffer().catch(() => new ArrayBuffer(0)));
  return bytes.byteLength > 0 && bytes.byteLength <= MAX_ICON_BYTES ? bytes : null;
}

import { cachedJson } from "../tokens/fetch.ts";
import type { DexPair } from "../tokens/info.ts";
import type { MinuteCandle } from "../research/execution.ts";
import { feeFromName, type PoolInput } from "../research/lp.ts";

/** The data the research tools read: public pool and price data, asked for at the moment and remembered briefly. Nothing here is stored. */

const GECKO = "https://api.geckoterminal.com/api/v2/networks/solana";
const WSOL = "So11111111111111111111111111111111111111112";

const isSol = (symbol: string | undefined) => symbol === "SOL" || symbol === "WSOL";

/** A token's pairs on Solana, deepest first. */
export async function solanaPairs(mint: string): Promise<DexPair[]> {
  const d = await cachedJson<DexPair[] | { pairs?: DexPair[] | null }>(`https://api.dexscreener.com/tokens/v1/solana/${mint}`, 30_000);
  const list = Array.isArray(d) ? d : (d.pairs ?? []);
  return list.filter((p) => p.chainId === "solana" && p.baseToken?.address === mint && p.pairAddress).sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0));
}

/** The deepest pool of a token that is quoted in SOL, or null: only there can a swap's SOL price be set against the pool's price. */
export async function solPool(mint: string): Promise<string | null> {
  const pair = (await solanaPairs(mint)).find((p) => isSol(p.quoteToken?.symbol));
  return pair?.pairAddress ?? null;
}

/** The one-minute candle of a pool (token priced in SOL) around a moment, or null. Candles come newest first as [seconds, open, high, low, close, volume]. */
export async function minuteCandle(pool: string, mint: string, time: number): Promise<MinuteCandle | null> {
  const start = Math.floor(time / 60) * 60;
  const url = `${GECKO}/pools/${encodeURIComponent(pool)}/ohlcv/minute?aggregate=1&limit=4&before_timestamp=${start + 120}&currency=token&token=${encodeURIComponent(mint)}`;
  const json = await cachedJson<{ data?: { attributes?: { ohlcv_list?: unknown } } }>(url, 10 * 60_000);
  const list = json.data?.attributes?.ohlcv_list;
  if (!Array.isArray(list)) return null;
  for (const row of list) {
    if (!Array.isArray(row) || row[0] !== start) continue;
    const [t, o, h, l, c] = row as number[];
    if ([o, h, l, c].every((v) => typeof v === "number" && v > 0)) return { t, o, h, l, c };
  }
  return null;
}

/** A pool's days of price (in the quote token) and volume (in dollars), oldest first, plus its name and fee. Null when the pool's fee is not published: it is never guessed. */
export async function poolForPlanner(pair: DexPair, days: number): Promise<PoolInput | null> {
  const address = pair.pairAddress;
  if (!address) return null;
  const info = await cachedJson<{ data?: { attributes?: { name?: string; pool_fee_percentage?: string | number | null } } }>(`${GECKO}/pools/${encodeURIComponent(address)}`, 10 * 60_000);
  const attrs = info.data?.attributes;
  const published = Number(attrs?.pool_fee_percentage);
  const feeRate = Number.isFinite(published) && published > 0 && published < 10 ? published / 100 : feeFromName(attrs?.name ?? "");
  if (!feeRate || !(pair.liquidity?.usd && pair.liquidity.usd > 0)) return null;
  const mint = pair.baseToken?.address ?? "";
  const q = `aggregate=1&limit=${days}`;
  const [price, dollars] = await Promise.all([
    cachedJson<{ data?: { attributes?: { ohlcv_list?: unknown } } }>(`${GECKO}/pools/${encodeURIComponent(address)}/ohlcv/day?${q}&currency=token&token=${encodeURIComponent(mint)}`, 10 * 60_000),
    cachedJson<{ data?: { attributes?: { ohlcv_list?: unknown } } }>(`${GECKO}/pools/${encodeURIComponent(address)}/ohlcv/day?${q}&currency=usd`, 10 * 60_000),
  ]);
  const volume = new Map<number, number>();
  for (const row of (dollars.data?.attributes?.ohlcv_list as unknown[]) ?? []) if (Array.isArray(row) && typeof row[0] === "number" && typeof row[5] === "number") volume.set(row[0], row[5]);
  const out: PoolInput["days"] = [];
  for (const row of (price.data?.attributes?.ohlcv_list as unknown[]) ?? []) {
    if (!Array.isArray(row) || typeof row[0] !== "number" || typeof row[4] !== "number") continue;
    out.push({ t: row[0], close: row[4], volumeUsd: volume.get(row[0]) ?? 0 });
  }
  out.sort((a, b) => a.t - b.t);
  return { name: attrs?.name ?? `${pair.baseToken?.symbol ?? "?"} / ${pair.quoteToken?.symbol ?? "?"}`, address, tvlUsd: pair.liquidity.usd, feeRate, days: out };
}

export { WSOL };

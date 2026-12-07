import { fetchHistory, isWalletAddress } from "../chain/helius.ts";
import { chainOf } from "../chain/chains.ts";
import { parseTrades, WSOL } from "../chain/trades.ts";
import type { Receive, Trade } from "../chain/types.ts";
import { getPriceLookup } from "../prices/live.ts";
import { priceAt } from "../prices/candles.ts";
import { rugcheckReport, tokenDetails } from "../agent/names.ts";
import { holderRow, orderRows, tradesInUsd, type HolderInput, type HolderRow } from "../tokens/floorHolders.ts";
import { isMint } from "../tokens/search.ts";

export interface FloorHolders {
  holders: HolderRow[];
  /** How many of the biggest holders were left out because they are a pool, an exchange or another known account. */
  skipped: number;
}

const memory = new Map<string, { at: number; value: FloorHolders }>();
const TTL = 5 * 60_000;
/** How many of the biggest holders are read (each is a few calls). */
const MAX_HOLDERS = 12;

/** Runs `fn` over `items` with at most `n` at a time, keeping their order. */
async function pool<T, R>(items: T[], n: number, fn: (x: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(n, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

/**
 * The biggest holders of a Solana token and what each paid, from RugCheck's list of them and each holder's own trades in the token (read from its token account, so only that token's
 * transactions are fetched). Known pools and exchanges are left out. Kept for five minutes. Null when the list or the prices cannot be read; never throws.
 */
export async function floorHolders(mint: string): Promise<FloorHolders | null> {
  if (!isMint(mint)) return null;
  const hit = memory.get(mint);
  if (hit && Date.now() - hit.at < TTL) return hit.value;
  const key = process.env.HELIUS_API_KEY;
  if (!key) return null;
  try {
    const [report, token, sol] = await Promise.all([rugcheckReport(mint), tokenDetails(mint), tokenDetails(WSOL)]);
    const r = report as { topHolders?: { address?: unknown; owner?: unknown; pct?: unknown; insider?: unknown }[]; knownAccounts?: Record<string, unknown> } | null;
    if (!r || !Array.isArray(r.topHolders)) return null;
    const known = r.knownAccounts && typeof r.knownAccounts === "object" ? r.knownAccounts : {};
    const all = r.topHolders.filter((h) => typeof h?.owner === "string" && typeof h?.address === "string" && isWalletAddress(h.owner as string) && isWalletAddress(h.address as string));
    const candidates = all.filter((h) => !((h.owner as string) in known) && !((h.address as string) in known));
    const wanted = candidates.slice(0, MAX_HOLDERS);
    const solUsd = sol?.priceUsd ?? null;
    const priceSol = token?.priceUsd && solUsd ? token.priceUsd / solUsd : null;
    const now = { priceUsd: token?.priceUsd ?? null, marketCapUsd: token?.marketCap ?? null };
    // Each holder's own trades in this token (read from its token account), before they are priced.
    const reads = await pool(wanted, 6, async (h) => {
      const input: HolderInput = { owner: h.owner as string, pct: typeof h.pct === "number" ? h.pct : 0, insider: h.insider === true };
      let trades: Trade[] = [];
      let receives: Receive[] = [];
      try {
        const hist = await fetchHistory(h.address as string, { apiKey: key, maxPages: 2, maxMs: 4_000 });
        const parsed = parseTrades(input.owner, hist.txs);
        trades = parsed.trades;
        receives = parsed.receives;
      } catch {
        /* nothing read for this one: it shows as no buy found */
      }
      return { input, trades, receives };
    });
    // SOL's price over the whole span of those trades, once. Without it, SOL's price now stands in for all of them.
    const times = reads.flatMap((r) => r.trades.map((t) => t.time));
    const solChain = chainOf("solana");
    const series = times.length > 0 ? await getPriceLookup()(solChain, solChain.native.price.address, Math.min(...times) - 3600, Math.floor(Date.now() / 1000)).catch(() => null) : null;
    const solUsdAt = (time: number): number | null => (series ? priceAt(series.candles, time) : solUsd);
    const rows: HolderRow[] = reads.map((r) => holderRow(r.input, mint, tradesInUsd(r.trades, solUsdAt), r.receives, now));
    const value: FloorHolders = { holders: orderRows(rows), skipped: all.length - candidates.length };
    if (memory.size > 100) memory.clear();
    memory.set(mint, { at: Date.now(), value });
    return value;
  } catch {
    return null;
  }
}

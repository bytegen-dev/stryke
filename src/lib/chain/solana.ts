import type { ChainAdapter } from "./adapter.ts";
import { fetchHistory, fetchSolBalance, fetchUsdcBalance } from "./helius.ts";
import { newestSignature } from "./solanaRpc.ts";
import { parseTrades } from "./trades.ts";

/** For each wallet, the newest signature seen by the plain read when Helius's history was last read for it. Kept for this server process only. */
const lookedPast = new Map<string, string>();

/**
 * Reads a Solana wallet through Helius: the transaction history behind `fetchHistory`, then the same parser the engine has always used. The raw Helius transactions stop
 * here; what goes up is the plain `ReadHistory` every chain's adapter returns.
 */
export function solanaAdapter(apiKey: string): ChainAdapter {
  return {
    async history(wallet, o) {
      // Most checks find nothing new. A plain Solana read of the newest signature (about one credit, and not Helius's) says so, and Helius's history read (its
      // costliest call) is made only when there is something to read. Also skipped when the newest is one the history read has already looked past (a failed
      // transaction it leaves out, say). When the plain read fails, the history read goes ahead as before.
      const newest = o.untilSignature ? await newestSignature(wallet) : null;
      if (newest !== null && (newest === o.untilSignature || newest === lookedPast.get(wallet))) return { ...parseTrades(wallet, []), newestSig: null, count: 0 };
      const h = await fetchHistory(wallet, { apiKey, untilSignature: o.untilSignature, maxPages: o.untilSignature ? 5 : 30, maxMs: o.untilSignature ? 10_000 : 20_000 });
      // Only once the history read has worked: a failed one is tried again on the next check.
      if (newest !== null) lookedPast.set(wallet, newest);
      const parsed = parseTrades(wallet, h.txs);
      // `txs` comes back newest first, so its head is the newest transaction seen (the one a later check stops at).
      return { ...parsed, newestSig: h.txs[0]?.signature ?? null, count: h.txs.length };
    },
    nativeBalance: (wallet) => fetchSolBalance(wallet),
    stableBalance: (wallet) => fetchUsdcBalance(wallet),
  };
}

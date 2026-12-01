import type { ChainAdapter } from "./adapter.ts";
import { fetchHistory, fetchSolBalance, fetchUsdcBalance } from "./helius.ts";
import { parseTrades } from "./trades.ts";

/**
 * Reads a Solana wallet through Helius: the transaction history behind `fetchHistory`, then the same parser the engine has always used. The raw Helius transactions stop
 * here; what goes up is the plain `ReadHistory` every chain's adapter returns.
 */
export function solanaAdapter(apiKey: string): ChainAdapter {
  return {
    async history(wallet, o) {
      const h = await fetchHistory(wallet, { apiKey, untilSignature: o.untilSignature, maxPages: o.untilSignature ? 5 : 30, maxMs: o.untilSignature ? 10_000 : 20_000 });
      const parsed = parseTrades(wallet, h.txs);
      // `txs` comes back newest first, so its head is the newest transaction seen (the one a later check stops at).
      return { ...parsed, newestSig: h.txs[0]?.signature ?? null, count: h.txs.length };
    },
    nativeBalance: (wallet) => fetchSolBalance(wallet, apiKey),
    stableBalance: (wallet) => fetchUsdcBalance(wallet, apiKey),
  };
}

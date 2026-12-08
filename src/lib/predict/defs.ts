import type { PredictMarket } from "./markets.ts";

/** What each market is about, and how the app opens it on the chain: the order here is each market's number on the program. */
export type PredictDef = Omit<PredictMarket, "chain" | "winner">;

const at = (iso: string) => Math.floor(Date.parse(iso) / 1000);

export const PREDICT_DEFS: PredictDef[] = [
  { id: "sol-250-dec", question: "Will SOL close above $250 on 31 December?", subject: "SOL", category: "crypto", chance: 0.41, L0: 4000, start: at("2026-12-01T00:00:00Z"), end: at("2026-12-31T23:59:00Z"), volume: 18_420, traders: 126, rules: "Decided by the SOL/USD close on the last day of December, 23:59 UTC, from Pyth." },
  { id: "btc-100k-dec", question: "Will BTC trade above $100,000 before 31 December?", subject: "BTC", category: "crypto", chance: 0.63, L0: 6000, start: at("2026-11-20T00:00:00Z"), end: at("2026-12-31T23:59:00Z"), volume: 52_900, traders: 311, rules: "Yes if BTC/USD touches $100,000 at any time before the end, on Pyth's price." },
  { id: "eth-4k-dec", question: "Will ETH close above $4,000 on 20 December?", subject: "ETH", category: "crypto", chance: 0.28, L0: 3000, start: at("2026-12-02T00:00:00Z"), end: at("2026-12-20T23:59:00Z"), volume: 9_730, traders: 84, rules: "Decided by the ETH/USD close on 20 December, 23:59 UTC, from Pyth." },
  { id: "sol-etf-dec", question: "Will a US spot SOL ETF hold over $1B by 31 December?", subject: "SOL", category: "crypto", chance: 0.34, L0: 2500, start: at("2026-11-25T00:00:00Z"), end: at("2026-12-31T23:59:00Z"), volume: 6_180, traders: 57, rules: "Decided from the combined assets reported by the ETF issuers on 31 December." },
  { id: "jup-top-dex", question: "Will Jupiter lead Solana DEX volume in December?", subject: "JUP", category: "crypto", chance: 0.72, L0: 2500, start: at("2026-12-01T00:00:00Z"), end: at("2026-12-31T23:59:00Z"), volume: 4_410, traders: 49, rules: "Yes if Jupiter's aggregated volume is the highest for December on DefiLlama." },
  { id: "sol-tvl-15b", question: "Will Solana DeFi TVL pass $15B by 24 December?", subject: "SOL", category: "crypto", chance: 0.22, L0: 2000, start: at("2026-12-03T00:00:00Z"), end: at("2026-12-24T23:59:00Z"), volume: 2_950, traders: 33, rules: "Yes if DefiLlama shows Solana TVL at or above $15B at the end." },
  { id: "usdc-sol-supply", question: "Will USDC on Solana top $12B by 31 December?", subject: "USDC", category: "crypto", chance: 0.55, L0: 2500, start: at("2026-12-01T00:00:00Z"), end: at("2026-12-31T23:59:00Z"), volume: 3_320, traders: 41, rules: "Decided from the USDC supply on Solana reported by Circle on 31 December." },
  { id: "btc-dom-60", question: "Will Bitcoin dominance end the week above 60%?", subject: "BTC", category: "crypto", chance: 0.5, L0: 1500, start: at("2026-12-08T00:00:00Z"), end: at("2026-12-14T23:59:00Z"), volume: 1_280, traders: 22, rules: "Decided by CoinMarketCap's Bitcoin dominance at 23:59 UTC on 14 December." },
];

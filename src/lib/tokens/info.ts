import { CHAINS } from "../chain/chains.ts";
import { httpsUrl } from "./search.ts";

/** What the token page shows about a token, built from DexScreener's pools for it. The deepest pool decides the price, the rest are added up. */

export interface DexPair {
  chainId?: string;
  dexId?: string;
  url?: string;
  pairAddress?: string;
  baseToken?: { address?: string; name?: string; symbol?: string };
  quoteToken?: { symbol?: string };
  priceUsd?: string | number;
  priceChange?: { m5?: number; h1?: number; h6?: number; h24?: number };
  liquidity?: { usd?: number };
  volume?: { h24?: number };
  fdv?: number;
  marketCap?: number;
  pairCreatedAt?: number;
  info?: { imageUrl?: string; websites?: { label?: string; url?: string }[]; socials?: { type?: string; url?: string }[] };
}

export interface TokenInfo {
  mint: string;
  name: string;
  symbol: string;
  logo: string | null;
  priceUsd: number | null;
  /** Percent change over 5 minutes, 1 hour, 6 hours and 24 hours, from the deepest pool. Null where it gives none. */
  change: { m5: number | null; h1: number | null; h6: number | null; h24: number | null };
  marketCap: number | null;
  fdv: number | null;
  liquidityUsd: number;
  volume24h: number;
  pools: number;
  /** The deepest pool: where the chart and the price come from. */
  topPool: { address: string; dex: string; pair: string; url: string | null } | null;
  /** When the oldest pool was made (ms since 1970), or null. */
  createdAt: number | null;
  links: { label: string; url: string }[];
}

const clip = (s: unknown, n: number) => (typeof s === "string" ? s.replace(/\s+/g, " ").trim().slice(0, n) : "");
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

/** A pool's own figure when it has one, else the middle of the figures the other pools give, else null. */
export function capOf(own: unknown, all: unknown[]): number | null {
  const mine = num(own);
  if (mine !== null && mine > 0) return mine;
  const found = all.map(num).filter((n): n is number => n !== null && n > 0).sort((a, b) => a - b);
  return found.length ? found[Math.floor(found.length / 2)] : null;
}

/** Mobula's picture of an EVM token (the chain by DexScreener's name for it), for when the pools give none. Missing for Solana and for a chain it has no number for. */
export function mobulaLogo(chainId: string, address: string): string | null {
  const id = Object.values(CHAINS).find((c) => c.dexScreener === chainId)?.evmChainId;
  return id && /^0x[0-9a-fA-F]{40}$/.test(address) ? `https://metadata.mobula.io/assets/logos/evm_${id}_${address.toLowerCase()}.webp` : null;
}

/** The token's details, or null when no pool for this mint on the chain was found. */
export function buildTokenInfo(pairs: DexPair[] | null | undefined, mint: string, chainId = "solana"): TokenInfo | null {
  // EVM addresses are the same token whatever their letter case; Solana's are not.
  const same = (a: string | undefined) => (mint.startsWith("0x") ? a?.toLowerCase() === mint.toLowerCase() : a === mint);
  const mine = (pairs ?? []).filter((p) => p.chainId === chainId && same(p.baseToken?.address));
  if (mine.length === 0) return null;
  const deepest = [...mine].sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))[0];
  const price = Number(deepest.priceUsd);
  const links = new Map<string, string>();
  for (const p of mine) {
    for (const w of p.info?.websites ?? []) {
      const url = httpsUrl(w.url);
      if (url && !links.has("Website")) links.set("Website", url);
    }
    for (const s of p.info?.socials ?? []) {
      const url = httpsUrl(s.url);
      const label = s.type === "twitter" ? "X" : s.type === "telegram" ? "Telegram" : s.type === "discord" ? "Discord" : s.type === "github" ? "GitHub" : null;
      if (url && label && !links.has(label)) links.set(label, url);
    }
  }
  const created = mine.map((p) => p.pairCreatedAt).filter((t): t is number => typeof t === "number" && t > 0);
  return {
    mint,
    name: clip(deepest.baseToken?.name, 60) || clip(deepest.baseToken?.symbol, 20) || "Unknown",
    symbol: clip(deepest.baseToken?.symbol, 20),
    logo: mine.map((p) => httpsUrl(p.info?.imageUrl)).find((u) => u) ?? mobulaLogo(chainId, mint),
    priceUsd: Number.isFinite(price) && price > 0 ? price : null,
    change: { m5: num(deepest.priceChange?.m5), h1: num(deepest.priceChange?.h1), h6: num(deepest.priceChange?.h6), h24: num(deepest.priceChange?.h24) },
    // Market cap and fully diluted value are the deepest pool's, as DexScreener shows them (one odd pool can report a wildly different figure). When that pool gives none, the middle one across pools.
    marketCap: capOf(deepest.marketCap, mine.map((p) => p.marketCap)),
    fdv: capOf(deepest.fdv, mine.map((p) => p.fdv)),
    liquidityUsd: mine.reduce((sum, p) => sum + (p.liquidity?.usd ?? 0), 0),
    volume24h: mine.reduce((sum, p) => sum + (p.volume?.h24 ?? 0), 0),
    pools: mine.length,
    topPool: deepest.pairAddress ? { address: deepest.pairAddress, dex: clip(deepest.dexId, 30), pair: `${clip(deepest.baseToken?.symbol, 20)}/${clip(deepest.quoteToken?.symbol, 20)}`, url: httpsUrl(deepest.url) } : null,
    createdAt: created.length ? Math.min(...created) : null,
    links: [...links].map(([label, url]) => ({ label, url })),
  };
}

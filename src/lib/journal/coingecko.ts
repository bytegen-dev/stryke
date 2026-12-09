import type { JournalEntry } from "./types.ts";

/**
 * Prices for the journal, from CoinGecko: the price of a coin at a past moment, to score a decision against. A token is found by its contract address on its chain, a perps
 * market by its ticker. One coin's day or week is one call.
 *
 *   COINGECKO_API_KEY    the key. Without it nothing is scored (the entries wait).
 *   COINGECKO_API_PLAN   "pro" for a paid plan's key (pro-api.coingecko.com); anything else is the free demo key.
 */

export type Fetch = (url: string, init?: { headers?: Record<string, string> }) => Promise<{ ok: boolean; status: number; json: () => Promise<unknown> }>;

/** Where a coin is looked up. */
export type CoinRef = { by: "id"; id: string } | { by: "contract"; platform: string; address: string };

/** CoinGecko's names for the chains the app trades on. The others (a test network) are not priced. */
const PLATFORMS: Record<string, string> = { solana: "solana", ethereum: "ethereum", base: "base", bnb: "binance-smart-chain", arbitrum: "arbitrum-one" };

/** Perps tickers whose CoinGecko id is not found by a search, or is easy to get wrong. */
const KNOWN_IDS: Record<string, string> = { BTC: "bitcoin", ETH: "ethereum", SOL: "solana", BNB: "binancecoin", XRP: "ripple", DOGE: "dogecoin", ADA: "cardano", AVAX: "avalanche-2", LINK: "chainlink", HYPE: "hyperliquid", SUI: "sui", TON: "the-open-network", TRX: "tron", LTC: "litecoin", BCH: "bitcoin-cash", DOT: "polkadot", NEAR: "near", APT: "aptos", ARB: "arbitrum", OP: "optimism", INJ: "injective-protocol", WIF: "dogwifcoin", PEPE: "pepe", BONK: "bonk", JUP: "jupiter-exchange-solana", AAVE: "aave", UNI: "uniswap", ATOM: "cosmos" };

/** The coin a journal entry is about, or null when CoinGecko has no way to find it (a market of a stock, a prediction market). */
export function coinRefOf(entry: Pick<JournalEntry, "kind" | "subject" | "chain" | "symbol">): CoinRef | null {
  if (entry.kind === "spot") {
    const platform = PLATFORMS[entry.chain ?? "solana"];
    return platform ? { by: "contract", platform, address: entry.subject } : null;
  }
  if (entry.kind === "perp" || entry.kind === "strike") {
    // A market of another dex ("xyz:TSLA") is not a coin.
    if (entry.subject.includes(":")) return null;
    const ticker = entry.subject.toUpperCase().replace(/^K(?=(PEPE|BONK|SHIB|FLOKI)$)/, "");
    const id = KNOWN_IDS[ticker];
    return id ? { by: "id", id } : { by: "id", id: `search:${ticker}` };
  }
  return null;
}

export interface Gecko {
  /** The coin's price in dollars nearest to `atSec` (seconds), or null when it has no price near then. */
  priceAt(ref: CoinRef, atSec: number): Promise<number | null>;
  /** Whether there is a key to ask with. */
  configured: boolean;
}

/** How far from the asked moment a price may be and still count (seconds): CoinGecko's points are 5 minutes apart for a short range and an hour for a longer one. */
const NEAR = 2 * 3_600;

export function createGecko(opts: { key?: string; pro?: boolean; fetchImpl?: Fetch } = {}): Gecko {
  const key = opts.key;
  const base = opts.pro ? "https://pro-api.coingecko.com/api/v3" : "https://api.coingecko.com/api/v3";
  const header = opts.pro ? "x-cg-pro-api-key" : "x-cg-demo-api-key";
  const doFetch: Fetch = opts.fetchImpl ?? ((url, init) => fetch(url, init));
  const ids = new Map<string, string | null>();

  async function get(path: string): Promise<unknown | null> {
    if (!key) return null;
    const res = await doFetch(`${base}${path}`, { headers: { [header]: key, accept: "application/json" } });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`CoinGecko answered ${res.status}`);
    return res.json();
  }

  /** The id CoinGecko gives a ticker: the exact match with the best market cap rank. */
  async function idOf(ticker: string): Promise<string | null> {
    if (ids.has(ticker)) return ids.get(ticker) ?? null;
    const body = (await get(`/search?query=${encodeURIComponent(ticker)}`)) as { coins?: { id?: string; symbol?: string; market_cap_rank?: number | null }[] } | null;
    const exact = (body?.coins ?? []).filter((c) => c.id && c.symbol?.toUpperCase() === ticker && typeof c.market_cap_rank === "number").sort((a, b) => a.market_cap_rank! - b.market_cap_rank!);
    const id = exact[0]?.id ?? null;
    ids.set(ticker, id);
    return id;
  }

  return {
    configured: !!key,
    async priceAt(ref, atSec) {
      let path: string;
      if (ref.by === "contract") path = `/coins/${ref.platform}/contract/${encodeURIComponent(ref.address)}`;
      else {
        const id = ref.id.startsWith("search:") ? await idOf(ref.id.slice(7)) : ref.id;
        if (!id) return null;
        path = `/coins/${id}`;
      }
      // A window around the moment: wide enough to hold at least one point at CoinGecko's spacing.
      const from = Math.floor(atSec - 3 * 3_600);
      const to = Math.floor(atSec + 3 * 3_600);
      const body = (await get(`${path}/market_chart/range?vs_currency=usd&from=${from}&to=${to}`)) as { prices?: [number, number][] } | null;
      const points = (body?.prices ?? []).filter((p) => Array.isArray(p) && p[1] > 0);
      if (!points.length) return null;
      let best = points[0];
      for (const p of points) if (Math.abs(p[0] / 1000 - atSec) < Math.abs(best[0] / 1000 - atSec)) best = p;
      return Math.abs(best[0] / 1000 - atSec) <= NEAR ? best[1] : null;
    },
  };
}

let shared: Gecko | undefined;

/** The one the server uses, made from the environment. */
export function getGecko(): Gecko {
  return (shared ??= createGecko({ key: process.env.COINGECKO_API_KEY, pro: process.env.COINGECKO_API_PLAN === "pro" }));
}

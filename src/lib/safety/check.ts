import { solanaRpc } from "../chain/solanaRpc.ts";
import { assessEvm, assessMint, UNKNOWN, withRug, withSellTest, type Safety } from "./safety.ts";
import { testSell, type SellTest } from "./sellTest.ts";
import { keep, loadKept } from "./kept.ts";
import { rugCheck } from "./rugcheck.ts";

/** GoPlus's ids for the EVM chains the app trades on. */
const GOPLUS: Record<string, number> = { ethereum: 1, base: 8453, bnb: 56, arbitrum: 42161, robinhood: 4663 };
async function solanaMints(mints: string[]): Promise<Safety[]> {
  const res = await solanaRpc<{ value?: unknown[] }>("mainnet", "getMultipleAccounts", [mints, { encoding: "jsonParsed", commitment: "confirmed" }], 6_000);
  return mints.map((m, i) => assessMint(m, res?.value?.[i]));
}

/** One address a request: GoPlus's free tier answers only the first of a list. */
async function evmToken(chainId: number, address: string): Promise<Safety> {
  try {
    const res = await fetch(`https://api.gopluslabs.io/api/v1/token_security/${chainId}?contract_addresses=${address}`, { signal: AbortSignal.timeout(6_000), cache: "no-store" });
    const j = (await res.json()) as { result?: Record<string, unknown> };
    return assessEvm(j.result?.[address.toLowerCase()]);
  } catch {
    return UNKNOWN;
  }
}

/** The safety of each address on a chain. Only token addresses are sent out. Never throws: what cannot be read is "unknown", which is not kept. */
export async function checkTokens(chain: string, addresses: string[]): Promise<Record<string, Safety>> {
  const out: Record<string, Safety> = {};
  const all = [...new Set(addresses)];
  const kept = await loadKept<Safety>(all.map((a) => `${chain}:${a}`));
  const need: string[] = [];
  for (const a of all) {
    const hit = kept.get(`${chain}:${a}`);
    if (hit) out[a] = hit.body;
    else need.push(a);
  }
  if (need.length) {
    const chainId = GOPLUS[chain];
    const found = chain === "solana" ? await solanaMints(need.slice(0, 100)).catch(() => []) : chainId ? await Promise.all(need.slice(0, 30).map((a) => evmToken(chainId, a))) : [];
    need.forEach((a, i) => {
      out[a] = found[i] ?? UNKNOWN;
      if (out[a].level !== "unknown") keep(`${chain}:${a}`, out[a]);
    });
  }
  return out;
}

/** A check that said nothing (a busy data source, no holder to try) is not saved, and is asked again after a minute. */
const RETRY_MS = 60_000;
const nothing = new Map<string, number>();

/** One slower check of a coin, run at most once in half an hour for everyone. */
async function once<T>(key: string, run: () => Promise<T | null>): Promise<{ at: number; body: T } | null> {
  const hit = (await loadKept<T>([key])).get(key);
  if (hit) return hit;
  if (Date.now() - (nothing.get(key) ?? 0) < RETRY_MS) return null;
  const body = await run();
  const at = Date.now();
  if (body !== null) {
    keep(key, body, at);
    return { at, body };
  }
  if (nothing.size > 2_000) nothing.clear();
  nothing.set(key, at);
  return null;
}

/**
 * One Solana coin's safety with a holder's sale tried and RugCheck asked as well. It takes a few seconds, so it is for a coin's own page, not a list. `checkedAt` is
 * given only when both answered.
 */
export async function checkWithSale(mint: string): Promise<Safety> {
  const safety = (await checkTokens("solana", [mint]))[mint] ?? UNKNOWN;
  if (safety.level === "unknown") return safety;
  const [sale, rug] = await Promise.all([once<SellTest>(`sale:${mint}`, () => testSell(mint)), once(`rug:${mint}`, () => rugCheck(mint))]);
  const all = withRug(withSellTest(safety, sale?.body ?? null), rug?.body ?? null);
  return sale && rug ? { ...all, checkedAt: Math.min(sale.at, rug.at) } : all;
}

/** The list without the coins found dangerous. One that could not be checked stays, with nothing said about it. */
export async function withoutDangerous<T extends { mint: string }>(chain: string, rows: T[]): Promise<(T & { safety: Safety })[]> {
  const found = await checkTokens(chain, rows.map((r) => r.mint));
  return rows.map((r) => ({ ...r, safety: found[r.mint] ?? UNKNOWN })).filter((r) => r.safety.level !== "danger");
}

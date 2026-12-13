import { solanaRpc } from "../chain/solanaRpc.ts";
import { assessEvm, assessMint, UNKNOWN, withSellTest, type Safety } from "./safety.ts";
import { testSell, type SellTest } from "./sellTest.ts";

/** GoPlus's ids for the EVM chains the app trades on. */
const GOPLUS: Record<string, number> = { ethereum: 1, base: 8453, bnb: 56, arbitrum: 42161 };
/** A coin's powers can be given up but rarely appear, so an answer is kept for ten minutes. A failed read is not kept. */
const KEEP_MS = 600_000;
const kept = new Map<string, { at: number; safety: Safety }>();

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

/** The safety of each address on a chain. Only token addresses are sent out. Never throws: what cannot be read is "unknown". */
export async function checkTokens(chain: string, addresses: string[]): Promise<Record<string, Safety>> {
  const out: Record<string, Safety> = {};
  const need: string[] = [];
  for (const a of new Set(addresses)) {
    const hit = kept.get(`${chain}:${a}`);
    if (hit && Date.now() - hit.at < KEEP_MS) out[a] = hit.safety;
    else need.push(a);
  }
  if (need.length) {
    const chainId = GOPLUS[chain];
    const found = chain === "solana" ? await solanaMints(need.slice(0, 100)).catch(() => []) : chainId ? await Promise.all(need.slice(0, 30).map((a) => evmToken(chainId, a))) : [];
    if (kept.size > 2_000) kept.clear();
    need.forEach((a, i) => {
      out[a] = found[i] ?? UNKNOWN;
      if (out[a].level !== "unknown") kept.set(`${chain}:${a}`, { at: Date.now(), safety: out[a] });
    });
  }
  return out;
}

const sales = new Map<string, { at: number; test: SellTest | null }>();
/** A test that said nothing (a busy data source, no holder to try) is asked again soon. */
const RETRY_MS = 60_000;

/** One Solana coin's safety with a holder's sale tried as well. It takes a few seconds, so it is for a coin's own page, not a list. */
export async function checkWithSale(mint: string): Promise<Safety> {
  const safety = (await checkTokens("solana", [mint]))[mint] ?? UNKNOWN;
  if (safety.level === "unknown") return safety;
  let hit = sales.get(mint);
  if (!hit || Date.now() - hit.at >= (hit.test ? KEEP_MS : RETRY_MS)) {
    if (sales.size > 2_000) sales.clear();
    hit = { at: Date.now(), test: await testSell(mint) };
    sales.set(mint, hit);
  }
  return withSellTest(safety, hit.test);
}

/** The list without the coins found dangerous. One that could not be checked stays, with nothing said about it. */
export async function withoutDangerous<T extends { mint: string }>(chain: string, rows: T[]): Promise<(T & { safety: Safety })[]> {
  const found = await checkTokens(chain, rows.map((r) => r.mint));
  return rows.map((r) => ({ ...r, safety: found[r.mint] ?? UNKNOWN })).filter((r) => r.safety.level !== "danger");
}

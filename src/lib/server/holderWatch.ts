import { encodeBase58 } from "../base58.ts";
import { rpcEndpoint } from "./solanaRpcProxy.ts";
import type { TopAccount } from "../watch/holderWatch.ts";

/** The program that owns an ordinary wallet's account. A pool's authority is an address nothing signs for, which has no account at all, so it is not found here. */
const SYSTEM_PROGRAM = "11111111111111111111111111111111";

async function rpc<T>(method: string, params: unknown[]): Promise<T | null> {
  try {
    const res = await fetch(rpcEndpoint("mainnet"), { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(6_000), cache: "no-store" });
    if (!res.ok) return null;
    return ((await res.json()) as { result?: T }).result ?? null;
  } catch {
    return null;
  }
}

interface Account {
  owner?: string;
  data?: [string, string];
}

/** The accounts at these addresses (null where there is none). Null when the read failed. */
async function accounts(addresses: string[]): Promise<(Account | null)[] | null> {
  if (addresses.length === 0) return [];
  const r = await rpc<{ value?: (Account | null)[] }>("getMultipleAccounts", [addresses, { encoding: "base64", commitment: "confirmed" }]);
  return r?.value ?? null;
}

/** A token account's owner and raw balance from its data (the layout both token programs share: mint, owner, amount). */
function parseTokenAccount(a: Account | null): { owner: string; amount: bigint } | null {
  const b64 = a?.data?.[0];
  if (!b64) return null;
  const b = Buffer.from(b64, "base64");
  if (b.length < 72) return null;
  return { owner: encodeBase58(b.subarray(32, 64)), amount: b.readBigUInt64LE(64) };
}

const topMemory = new Map<string, { at: number; value: { supply: bigint; top: TopAccount[] } }>();
const balanceMemory = new Map<string, { at: number; value: Record<string, bigint> }>();

/**
 * A token's biggest accounts that belong to ordinary wallets, with the token's supply: the twenty largest accounts, each one's owner, and only those whose owner is a system account
 * (pools and programs are not). Kept for ten minutes. Null when it cannot be read; never throws.
 */
export async function topWallets(mint: string): Promise<{ supply: bigint; top: TopAccount[] } | null> {
  const hit = topMemory.get(mint);
  if (hit && Date.now() - hit.at < 10 * 60_000) return hit.value;
  try {
    const [largest, supply] = await Promise.all([rpc<{ value?: { address?: string; amount?: string }[] }>("getTokenLargestAccounts", [mint, { commitment: "confirmed" }]), rpc<{ value?: { amount?: string } }>("getTokenSupply", [mint, { commitment: "confirmed" }])]);
    const list = (largest?.value ?? []).filter((x): x is { address: string; amount: string } => typeof x.address === "string" && typeof x.amount === "string").slice(0, 20);
    if (list.length === 0 || !supply?.value?.amount) return null;
    const tokenAccounts = await accounts(list.map((x) => x.address));
    if (!tokenAccounts) return null;
    const owned = list.map((x, i) => ({ x, parsed: parseTokenAccount(tokenAccounts[i]) })).filter((r): r is { x: { address: string; amount: string }; parsed: { owner: string; amount: bigint } } => r.parsed !== null);
    const owners = await accounts([...new Set(owned.map((r) => r.parsed.owner))]);
    if (!owners) return null;
    const wallets = new Set([...new Set(owned.map((r) => r.parsed.owner))].filter((_, i) => owners[i]?.owner === SYSTEM_PROGRAM));
    const top: TopAccount[] = owned.filter((r) => wallets.has(r.parsed.owner)).map((r) => ({ account: r.x.address, owner: r.parsed.owner, amount: BigInt(r.x.amount) }));
    const value = { supply: BigInt(supply.value.amount), top };
    if (topMemory.size > 200) topMemory.clear();
    topMemory.set(mint, { at: Date.now(), value });
    return value;
  } catch {
    return null;
  }
}

/** What each of these token accounts holds now, raw (a closed account is 0). Kept for a minute, so every account watching the same token shares one read. Null when it cannot be read; never throws. */
export async function balancesOf(addresses: string[]): Promise<Record<string, bigint> | null> {
  const list = [...new Set(addresses)].sort().slice(0, 100);
  if (list.length === 0) return {};
  const key = list.join(",");
  const hit = balanceMemory.get(key);
  if (hit && Date.now() - hit.at < 60_000) return hit.value;
  try {
    const read = await accounts(list);
    if (!read) return null;
    const value: Record<string, bigint> = {};
    list.forEach((address, i) => (value[address] = parseTokenAccount(read[i])?.amount ?? 0n));
    if (balanceMemory.size > 200) balanceMemory.clear();
    balanceMemory.set(key, { at: Date.now(), value });
    return value;
  } catch {
    return null;
  }
}

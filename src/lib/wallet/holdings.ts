const SOLANA_RPC_URL = process.env.NEXT_PUBLIC_SOLANA_RPC_URL ?? "/api/wallet/solana-rpc";
const TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM_ID = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

/** One token a wallet holds: how much, in the token's own units. */
export interface Holding {
  mint: string;
  decimals: number;
  amount: number;
}

interface ParsedAccount {
  account: { data: { parsed?: { info?: { mint?: string; tokenAmount?: { amount: string; decimals: number } } } } };
}

async function accountsOf(owner: string, programId: string): Promise<ParsedAccount[]> {
  const res = await fetch(SOLANA_RPC_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTokenAccountsByOwner", params: [owner, { programId }, { encoding: "jsonParsed", commitment: "confirmed" }] }),
    cache: "no-store",
  });
  const j = (await res.json().catch(() => null)) as { result?: { value?: ParsedAccount[] }; error?: unknown } | null;
  if (!res.ok || !Array.isArray(j?.result?.value)) throw new Error("The tokens in this wallet couldn't be read. Try again.");
  return j.result.value;
}

/** Every token a wallet holds a balance of (classic and Token-2022), biggest first, read straight from the chain. Tokens with nothing in them are left out. */
export async function readHoldings(owner: string): Promise<Holding[]> {
  const [classic, extended] = await Promise.all([accountsOf(owner, TOKEN_PROGRAM_ID), accountsOf(owner, TOKEN_2022_PROGRAM_ID)]);
  const totals = new Map<string, { decimals: number; raw: bigint }>();
  for (const account of [...classic, ...extended]) {
    const info = account.account.data.parsed?.info;
    const amount = info?.tokenAmount;
    if (!info?.mint || !amount || !/^\d+$/.test(amount.amount)) continue;
    const decimals = Number(amount.decimals);
    if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) continue;
    const current = totals.get(info.mint) ?? { decimals, raw: BigInt(0) };
    if (current.decimals !== decimals) continue;
    current.raw += BigInt(amount.amount);
    totals.set(info.mint, current);
  }
  return [...totals]
    .map(([mint, t]) => ({ mint, decimals: t.decimals, amount: Number(t.raw) / 10 ** t.decimals }))
    .filter((h) => Number.isFinite(h.amount) && h.amount > 0)
    .sort((a, b) => b.amount - a.amount);
}

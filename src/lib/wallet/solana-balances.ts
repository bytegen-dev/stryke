const SOLANA_RPC_URL = process.env.NEXT_PUBLIC_SOLANA_RPC_URL ?? "/api/wallet/solana-rpc";
const TOKEN_PROGRAM_ID = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const TOKEN_2022_PROGRAM_ID = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

export interface SplTokenBalance {
  mint: string;
  decimals: number;
  amount: number;
  program: "token" | "token-2022";
}

export interface SolanaWalletBalances {
  native: number;
  tokens: SplTokenBalance[];
}

interface RpcResponse<T> {
  result?: T;
  error?: { message?: string };
}

async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  const response = await fetch(SOLANA_RPC_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Could not read this wallet's token balances.");
  const body = (await response.json()) as RpcResponse<T>;
  if (body.error || body.result === undefined) throw new Error(body.error?.message ?? "Could not read this wallet's token balances.");
  return body.result;
}

/** Reads the current SOL and all classic SPL and Token-2022 balances directly from Solana RPC. */
export async function readSolanaWalletBalances(owner: string): Promise<SolanaWalletBalances> {
  const [native, classic, token2022] = await Promise.all([
    rpc<{ value: number }>("getBalance", [owner, { commitment: "confirmed" }]),
    rpc<{ value: ParsedAccount[] }>("getTokenAccountsByOwner", [owner, { programId: TOKEN_PROGRAM_ID }, { encoding: "jsonParsed", commitment: "confirmed" }]),
    rpc<{ value: ParsedAccount[] }>("getTokenAccountsByOwner", [owner, { programId: TOKEN_2022_PROGRAM_ID }, { encoding: "jsonParsed", commitment: "confirmed" }]),
  ]);

  const totals = new Map<string, { decimals: number; raw: bigint; program: SplTokenBalance["program"] }>();
  for (const [accounts, program] of [[classic.value, "token"], [token2022.value, "token-2022"]] as const) {
    for (const account of accounts) {
      const info = account.account.data.parsed?.info;
      const amount = info?.tokenAmount;
      if (!info?.mint || !amount || !/^\d+$/.test(amount.amount)) continue;
      const decimals = Number(amount.decimals);
      if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) continue;
      const current = totals.get(info.mint) ?? { decimals, raw: BigInt(0), program };
      if (current.decimals !== decimals) continue;
      current.raw += BigInt(amount.amount);
      totals.set(info.mint, current);
    }
  }

  const tokens = [...totals].flatMap(([mint, token]) => {
    const amount = Number(token.raw) / 10 ** token.decimals;
    return Number.isFinite(amount) && amount > 0 ? [{ mint, decimals: token.decimals, amount, program: token.program }] : [];
  }).sort((a, b) => b.amount - a.amount);

  return { native: native.value / 1e9, tokens };
}

interface ParsedAccount {
  account: {
    data: {
      parsed?: {
        info?: {
          mint?: string;
          tokenAmount?: { amount: string; decimals: number };
        };
      };
    };
  };
}

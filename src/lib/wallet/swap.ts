/**
 * Buying and selling a token from a wallet the person signs with. A swap is priced and built by Jupiter (its free public API, which allows calls from the browser) and handed to
 * the person's own wallet, which shows it and asks them to approve. Nothing here holds a key or sends anything by itself: no wallet approval, no trade.
 */

export const WSOL = "So11111111111111111111111111111111111111112";
export const SOL_DECIMALS = 9;
/** Jupiter's free swap API. */
export const JUPITER = "https://lite-api.jup.ag/swap/v1";
/** How far from the quote the price may move before the swap fails, in basis points. */
export const SLIPPAGE_CHOICES = [50, 100, 300] as const;
export const DEFAULT_SLIPPAGE_BPS = 100;
/** A price impact at or above this many percent has to be agreed to. */
export const HIGH_IMPACT_PCT = 5;

export type Side = "buy" | "sell";

/** Turns a typed amount into the token's smallest unit, as text. Null for anything that is not a positive amount a token of that many decimals can hold. */
export function toRaw(amount: number, decimals: number): string | null {
  if (!Number.isFinite(amount) || amount <= 0 || !Number.isInteger(decimals) || decimals < 0 || decimals > 18) return null;
  const raw = Math.floor(amount * 10 ** decimals + 1e-9);
  return Number.isSafeInteger(raw) && raw >= 1 ? String(raw) : null;
}

/** The other way: a raw amount as whole tokens. */
export const fromRaw = (raw: string | number, decimals: number): number => Number(raw) / 10 ** decimals;

/** What a person is shown before they approve a swap. */
export interface SwapQuote {
  side: Side;
  mint: string;
  /** What goes in and what comes out, in whole units of each (SOL and the token). */
  inAmount: number;
  outAmount: number;
  /** The least that comes out if the price moves as far as the slippage allows. */
  minOutAmount: number;
  slippageBps: number;
  priceImpactPct: number;
  /** The exchanges the route goes through. */
  route: string[];
  /** Jupiter's own answer, handed back to it to build the transaction. */
  raw: unknown;
}

interface JupQuote {
  inAmount?: string;
  outAmount?: string;
  otherAmountThreshold?: string;
  priceImpactPct?: string;
  routePlan?: { swapInfo?: { label?: string } }[];
}

/** A quote from Jupiter's answer. Throws a plain sentence when the answer has no route or is not something a person should be asked to approve. */
export function readQuote(side: Side, mint: string, tokenDecimals: number, slippageBps: number, q: unknown): SwapQuote {
  const j = (q ?? {}) as JupQuote;
  if (!j.routePlan?.length || !j.inAmount || !j.outAmount) throw new Error("There is no route to swap this token right now.");
  const inDecimals = side === "buy" ? SOL_DECIMALS : tokenDecimals;
  const outDecimals = side === "buy" ? tokenDecimals : SOL_DECIMALS;
  const outAmount = fromRaw(j.outAmount, outDecimals);
  const minOutAmount = fromRaw(j.otherAmountThreshold ?? "0", outDecimals);
  if (!(outAmount > 0) || !(minOutAmount > 0)) throw new Error("That amount is too small to swap.");
  const impact = Number(j.priceImpactPct ?? 0);
  return {
    side,
    mint,
    inAmount: fromRaw(j.inAmount, inDecimals),
    outAmount,
    minOutAmount,
    slippageBps,
    priceImpactPct: Number.isFinite(impact) ? Math.abs(impact) * 100 : 0,
    route: [...new Set((j.routePlan ?? []).map((r) => r.swapInfo?.label).filter((l): l is string => !!l))],
    raw: q,
  };
}

/** Asks Jupiter what a swap would give. A buy spends `amount` SOL; a sell spends `amount` of the token. */
export async function quoteSwap(o: { side: Side; mint: string; amount: number; tokenDecimals: number; slippageBps?: number }): Promise<SwapQuote> {
  const slippageBps = o.slippageBps ?? DEFAULT_SLIPPAGE_BPS;
  const raw = toRaw(o.amount, o.side === "buy" ? SOL_DECIMALS : o.tokenDecimals);
  if (!raw) throw new Error("Type an amount to swap.");
  const url = new URL(`${JUPITER}/quote`);
  url.searchParams.set("inputMint", o.side === "buy" ? WSOL : o.mint);
  url.searchParams.set("outputMint", o.side === "buy" ? o.mint : WSOL);
  url.searchParams.set("amount", raw);
  url.searchParams.set("slippageBps", String(slippageBps));
  const res = await fetch(url, { signal: AbortSignal.timeout(10_000) });
  if (!res.ok) throw new Error(res.status === 400 || res.status === 404 ? "There is no route to swap this token right now." : "The swap price couldn't be read. Try again.");
  return readQuote(o.side, o.mint, o.tokenDecimals, slippageBps, await res.json());
}

/** Builds the transaction for a quote, as the bytes a wallet signs. It is for `from` only: any other wallet is refused by the transaction itself. */
export async function buildSwapTx(quote: SwapQuote, from: string): Promise<Uint8Array> {
  const res = await fetch(`${JUPITER}/swap`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ quoteResponse: quote.raw, userPublicKey: from, wrapAndUnwrapSol: true, dynamicComputeUnitLimit: true, prioritizationFeeLamports: { priorityLevelWithMaxLamports: { maxLamports: 500_000, priorityLevel: "high" } } }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error("The swap couldn't be prepared. Try again.");
  const body = (await res.json()) as { swapTransaction?: string; simulationError?: unknown };
  if (!body.swapTransaction) throw new Error("The swap couldn't be prepared. Try again.");
  if (body.simulationError) throw new Error("This swap would fail right now, so it was not sent to your wallet. Try a smaller amount or a higher slippage.");
  return Uint8Array.from(atob(body.swapTransaction), (c) => c.charCodeAt(0));
}

/** The wallet's balance of a token (whole tokens) and the token's decimals, through the app's limited RPC. Null balance when the wallet holds none. */
export async function tokenBalance(owner: string, mint: string): Promise<{ balance: number; decimals: number } | null> {
  const res = await fetch("/api/wallet/solana-rpc", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getTokenAccountsByOwner", params: [owner, { mint }, { encoding: "jsonParsed", commitment: "confirmed" }] }),
    cache: "no-store",
  });
  const j = (await res.json().catch(() => ({}))) as { result?: { value?: { account?: { data?: { parsed?: { info?: { tokenAmount?: { uiAmount?: number | null; decimals?: number } } } } } }[] } };
  const accounts = j.result?.value ?? [];
  if (!res.ok || !Array.isArray(accounts)) throw new Error("Your balance couldn't be read. Try again.");
  let balance = 0;
  let decimals: number | null = null;
  for (const a of accounts) {
    const t = a.account?.data?.parsed?.info?.tokenAmount;
    if (t && typeof t.decimals === "number") decimals = t.decimals;
    balance += t?.uiAmount ?? 0;
  }
  return decimals === null ? null : { balance, decimals };
}

/** The decimals of a token mint, read from the mint account itself (the byte at position 44 of both token programs). */
export async function mintDecimals(mint: string): Promise<number> {
  const res = await fetch("/api/wallet/solana-rpc", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAccountInfo", params: [mint, { encoding: "base64", commitment: "confirmed" }] }),
    cache: "no-store",
  });
  const j = (await res.json().catch(() => ({}))) as { result?: { value?: { data?: [string, string] } | null } };
  const data = j.result?.value?.data?.[0];
  if (!res.ok || !data) throw new Error("That doesn't look like a token on Solana.");
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  const d = bytes[44];
  if (bytes.length < 82 || d === undefined || d > 18) throw new Error("That doesn't look like a token on Solana.");
  return d;
}

/** The wallet's SOL balance, in SOL. */
export async function solBalance(owner: string): Promise<number> {
  const res = await fetch("/api/wallet/solana-rpc", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getBalance", params: [owner, { commitment: "confirmed" }] }), cache: "no-store" });
  const j = (await res.json().catch(() => ({}))) as { result?: { value?: number } };
  if (!res.ok || typeof j.result?.value !== "number") throw new Error("Your balance couldn't be read. Try again.");
  return j.result.value / 1e9;
}

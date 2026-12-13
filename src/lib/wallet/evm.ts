import { defineChain, encodeFunctionData, erc20Abi, formatUnits, parseUnits } from "viem";
import { robinhood } from "viem/chains";
import type { Chain, ChainId } from "../chain/chains.ts";
import type { TypedData } from "../perps/hyperliquid.ts";

/**
 * Reading and trading on an EVM chain from the browser. Reads go through the app's own proxy (the provider key stays on the server); swaps are priced and built by
 * KyberSwap through the app; every transaction is sent by the person's own wallet (`EvmSigner`), which shows it to them first.
 */

/** How the aggregator names a chain's own coin (ETH, BNB) as a token. */
export const NATIVE_TOKEN = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";

/** A transaction for a wallet to send. */
export interface EvmTx {
  chainId: number;
  to: `0x${string}`;
  data?: `0x${string}`;
  /** Wei, as a decimal string. */
  value?: string;
}

/** A wallet that can send transactions on EVM chains: a Privy one, or one connected from an extension. Answers the transaction's hash once it is sent. */
export interface EvmSigner {
  address: string;
  sendTransaction: (tx: EvmTx) => Promise<`0x${string}`>;
  /** Signs typed data (EIP-712), as Hyperliquid asks for approving a trading key or a withdrawal. Answers the hex signature. */
  signTypedData: (data: TypedData) => Promise<`0x${string}`>;
}

async function rpc<T>(chain: ChainId, method: string, params: unknown[]): Promise<T> {
  const res = await fetch("/api/evm/rpc", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ chain, method, params }) });
  const j = (await res.json().catch(() => null)) as { result?: T; error?: { message?: string } | string } | null;
  if (!res.ok || !j || j.error || j.result === undefined) throw new Error(typeof j?.error === "string" ? j.error : "The chain couldn't be read. Try again in a moment.");
  return j.result;
}

const call = (chain: ChainId, to: string, data: `0x${string}`) => rpc<`0x${string}`>(chain, "eth_call", [{ to, data }, "latest"]);

/** The wallet's own coin, in whole coins. */
export async function nativeBalance(chain: Chain, owner: string): Promise<number> {
  return Number(formatUnits(BigInt(await rpc<string>(chain.id, "eth_getBalance", [owner, "latest"])), 18));
}

/** A token's decimals. */
export async function tokenDecimals(chain: ChainId, token: string): Promise<number> {
  return Number(BigInt(await call(chain, token, encodeFunctionData({ abi: erc20Abi, functionName: "decimals" }))));
}

/** What the wallet holds of a token, in whole tokens, with the token's decimals. */
export async function tokenBalanceOf(chain: ChainId, token: string, owner: string): Promise<{ balance: number; raw: bigint; decimals: number }> {
  const [raw, decimals] = await Promise.all([call(chain, token, encodeFunctionData({ abi: erc20Abi, functionName: "balanceOf", args: [owner as `0x${string}`] })).then((h) => BigInt(h)), tokenDecimals(chain, token)]);
  return { raw, decimals, balance: Number(formatUnits(raw, decimals)) };
}

/** How much of a token a spender (the swap router) may move for the owner. */
export async function allowance(chain: ChainId, token: string, owner: string, spender: string): Promise<bigint> {
  return BigInt(await call(chain, token, encodeFunctionData({ abi: erc20Abi, functionName: "allowance", args: [owner as `0x${string}`, spender as `0x${string}`] })));
}

/** The transaction that lets the router move exactly `amount` of a token for the owner (no standing permission for more). */
export const approveTx = (chainId: number, token: string, spender: string, amount: bigint): EvmTx => ({ chainId, to: token as `0x${string}`, data: encodeFunctionData({ abi: erc20Abi, functionName: "approve", args: [spender as `0x${string}`, amount] }) });

/** Sending the chain's own coin, or a token, to an address. */
export function transferTx(chainId: number, token: string | null, to: string, raw: bigint): EvmTx {
  if (!token) return { chainId, to: to as `0x${string}`, value: raw.toString() };
  return { chainId, to: token as `0x${string}`, data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [to as `0x${string}`, raw] }) };
}

/** A whole amount in a token's smallest units, or null when it is not a positive number. */
export function toUnits(amount: string, decimals: number): bigint | null {
  try {
    const v = parseUnits(amount.trim(), decimals);
    return v > BigInt(0) ? v : null;
  } catch {
    return null;
  }
}

export interface EvmQuote {
  route: unknown;
  routerAddress: string;
  /** What comes out, in the output token's smallest units. */
  amountOut: string;
  amountInUsd: number | null;
  amountOutUsd: number | null;
  gasUsd: number | null;
}

async function swapApi<T>(body: object): Promise<T> {
  const res = await fetch("/api/evm/swap", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = (await res.json().catch(() => null)) as (T & { error?: string }) | null;
  if (!res.ok || !j) throw new Error(j?.error ?? "Trading is unavailable right now. Try again in a moment.");
  return j;
}

/** The best route for swapping `amountIn` (smallest units) of one token for another. */
export const quoteEvmSwap = (chain: ChainId, tokenIn: string, tokenOut: string, amountIn: bigint) => swapApi<EvmQuote>({ step: "quote", chain, tokenIn, tokenOut, amountIn: amountIn.toString() });

/** The swap transaction for a quote, from and to the sender, allowing the price to move by `slippageBps`. */
export const buildEvmSwap = (chain: ChainId, route: unknown, sender: string, slippageBps: number) => swapApi<{ to: `0x${string}`; data: `0x${string}`; value: string; amountOut: string }>({ step: "build", chain, route, sender, slippageBps });

/** Waits until a transaction has landed: true when it went through, false when it failed. Gives up after `timeoutMs` (then it may still land). */
export async function waitForTx(chain: ChainId, hash: string, timeoutMs = 90_000): Promise<boolean | null> {
  const until = Date.now() + timeoutMs;
  while (Date.now() < until) {
    const r = await rpc<{ status?: string } | null>(chain, "eth_getTransactionReceipt", [hash]).catch(() => null);
    if (r?.status) return r.status === "0x1";
    await new Promise((ok) => setTimeout(ok, 2_000));
  }
  return null;
}

/** An EIP-1193 provider, as wallet extensions give one. */
export interface Eip1193 {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
}

/** The EVM wallet extensions in this browser, as each announces itself (EIP-6963), with its name and icon. */
export function findEvmWallets(timeoutMs = 400): Promise<{ id: string; name: string; icon: string; provider: Eip1193 }[]> {
  return new Promise((resolve) => {
    const found = new Map<string, { id: string; name: string; icon: string; provider: Eip1193 }>();
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ info?: { uuid?: string; name?: string; icon?: string; rdns?: string }; provider?: Eip1193 }>).detail;
      if (d?.provider && d.info?.name) found.set(d.info.rdns ?? d.info.uuid ?? d.info.name, { id: d.info.rdns ?? d.info.uuid ?? d.info.name, name: d.info.name, icon: d.info.icon ?? "", provider: d.provider });
    };
    window.addEventListener("eip6963:announceProvider", on);
    window.dispatchEvent(new Event("eip6963:requestProvider"));
    setTimeout(() => {
      window.removeEventListener("eip6963:announceProvider", on);
      resolve([...found.values()]);
    }, timeoutMs);
  });
}

/** Thrown when the person turns down a request in their wallet. */
export class EvmCancelled extends Error {}
const cancelled = (e: unknown) => typeof e === "object" && e !== null && ((e as { code?: unknown }).code === 4001 || /reject|denied|cancel/i.test(String((e as { message?: unknown }).message ?? "")));

/** Elysium (Kinetiq's layer 2 on Hyperliquid, whose gas is HYPE), which viem does not come with. */
export const elysium = defineChain({
  id: 99901,
  name: "Elysium",
  nativeCurrency: { name: "HYPE", symbol: "HYPE", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc.elysium.kinetiq.xyz"] } },
  blockExplorers: { default: { name: "Elysium Explorer", url: "https://elysium.kinetiq.xyz/explorer" } },
});

/** Chains a wallet may not have yet: it is offered the chain's details, and asked to add it, the first time it is moved there. */
const ADDABLE = [robinhood, elysium];

/** Moves a wallet to a chain, adding the chain first when the wallet doesn't know it. */
async function switchTo(provider: Eip1193, id: number): Promise<void> {
  const chainId = `0x${id.toString(16)}`;
  const move = () => provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId }] });
  try {
    await move();
  } catch (e) {
    const chain = ADDABLE.find((c) => c.id === id);
    // 4902 is a wallet saying it has no such chain (some say so only in words); turning the switch down is left as it is.
    if (!chain || cancelled(e)) throw e;
    await provider.request({ method: "wallet_addEthereumChain", params: [{ chainId, chainName: chain.name, nativeCurrency: chain.nativeCurrency, rpcUrls: chain.rpcUrls.default.http, blockExplorerUrls: [chain.blockExplorers.default.url] }] });
    await move();
  }
}

/** A signer for an account of an extension wallet: it switches the wallet to the chain first, then asks it to send. */
export function injectedSigner(provider: Eip1193, address: string): EvmSigner {
  return {
    address,
    async sendTransaction(tx) {
      try {
        await switchTo(provider, tx.chainId);
        const hash = await provider.request({ method: "eth_sendTransaction", params: [{ from: address, to: tx.to, data: tx.data, value: tx.value ? `0x${BigInt(tx.value).toString(16)}` : undefined }] });
        return hash as `0x${string}`;
      } catch (e) {
        if (cancelled(e)) throw new EvmCancelled("Cancelled. Nothing was sent.");
        throw e;
      }
    },
    async signTypedData(data) {
      try {
        // Wallets only sign typed data for the chain they are on, so they are moved to the one it names first.
        await switchTo(provider, data.domain.chainId);
        const full = { ...data, types: { EIP712Domain: [{ name: "name", type: "string" }, { name: "version", type: "string" }, { name: "chainId", type: "uint256" }, { name: "verifyingContract", type: "address" }], ...data.types } };
        return (await provider.request({ method: "eth_signTypedData_v4", params: [address, JSON.stringify(full)] })) as `0x${string}`;
      } catch (e) {
        if (cancelled(e)) throw new EvmCancelled("Cancelled. Nothing was signed.");
        throw e;
      }
    },
  };
}

/** Asks an extension for its accounts (connecting it if needed) and has the first sign a text message. Answers the address and the signature. */
export async function connectAndSign(provider: Eip1193, message: (address: string) => Promise<string>): Promise<{ address: string; signature: string; signer: EvmSigner }> {
  try {
    const accounts = (await provider.request({ method: "eth_requestAccounts" })) as string[];
    const address = accounts?.[0];
    if (!address) throw new Error("The wallet didn't share an account.");
    const text = await message(address);
    const signature = (await provider.request({ method: "personal_sign", params: [`0x${Array.from(new TextEncoder().encode(text), (b) => b.toString(16).padStart(2, "0")).join("")}`, address] })) as string;
    return { address, signature, signer: injectedSigner(provider, address) };
  } catch (e) {
    if (cancelled(e)) throw new EvmCancelled("Cancelled. Nothing was signed.");
    throw e;
  }
}

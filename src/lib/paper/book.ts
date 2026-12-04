import { decodeBase58, encodeBase58 } from "../base58.ts";
import { CHAINS, isChainId, type ChainId } from "../chain/chains.ts";

/**
 * The two paper accounts a wallet can have, kept by the same program on devnet: paper SOL for Solana tokens, and pUSD (paper dollars) for tokens on the EVM chains, all
 * from one balance. Each is its own account (its own seed), and each signs prices under its own tag, so a price for one can never be used in the other.
 */
export type PaperBook = "sol" | "usd";

/** The seed of each book's account, after which comes the trader's address (anchor/programs/paper-trading/src/constants.rs). */
export const BOOK_SEED: Record<PaperBook, string> = { sol: "paper", usd: "paper-usd" };

/** What each book's balance is called, and its unit. Both keep nine decimals. */
export const BOOK_UNIT: Record<PaperBook, { unit: string; name: string }> = { sol: { unit: "SOL", name: "paper SOL" }, usd: { unit: "pUSD", name: "pUSD" } };

/** What a new (or reset) pUSD account starts with: 10,000 pUSD, with nine decimals. */
export const STARTING_BALANCE_USD = 10_000_000_000_000n;

/** The book a token on this chain is paper traded in: Solana tokens in paper SOL, every other chain's in pUSD. */
export const bookFor = (chain: ChainId): PaperBook => (chain === "solana" ? "sol" : "usd");

/** Chains whose tokens can be paper traded in pUSD: the EVM chains DexScreener prices. */
export const isUsdChain = (chain: ChainId): boolean => CHAINS[chain].kind === "evm" && Boolean(CHAINS[chain].dexScreener);

const TAG = 12;

/**
 * The 32 bytes a pUSD account keeps for a token (where a Solana mint would be): the chain's id in the first 12 bytes (ASCII, padded with zeros), then the token's 20-byte
 * address. The program never reads anything at this key; it only keeps lots of the same token together, and the chain in it keeps the same address on two chains apart.
 * As base58, the way the program's client writes an address.
 */
export function tokenKey(chain: ChainId, address: string): string {
  const id = new TextEncoder().encode(chain);
  if (id.length > TAG) throw new Error("That chain's name is too long for a token key.");
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) throw new Error("That isn't a token address on that chain.");
  const out = new Uint8Array(32);
  out.set(id, 0);
  for (let i = 0; i < 20; i++) out[TAG + i] = parseInt(address.slice(2 + i * 2, 4 + i * 2), 16);
  return encodeBase58(out);
}

/** The chain and (lowercase) address a pUSD account's token key stands for, or null when it isn't one. */
export function fromTokenKey(key: string): { chain: ChainId; address: string } | null {
  const bytes = decodeBase58(key);
  if (bytes?.length !== 32) return null;
  const end = bytes.subarray(0, TAG).indexOf(0);
  const name = new TextDecoder().decode(bytes.subarray(0, end === -1 ? TAG : end));
  if (bytes.subarray(end === -1 ? TAG : end, TAG).some((b) => b !== 0) || !isChainId(name) || !isUsdChain(name)) return null;
  const address = `0x${[...bytes.subarray(TAG)].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
  return { chain: name, address };
}

import { decodeBase58, encodeBase58 } from "../base58.ts";
import { CHAINS, isChainId, type ChainId } from "../chain/chains.ts";

/**
 * How the demo account names a token. It holds tokens from several chains in one balance of dollars, so each token is kept under 32 bytes: a Solana token's own mint, or
 * for a token on an EVM chain, the chain's id in the first 12 bytes (ASCII, padded with zeros) then its 20-byte address. The program never reads anything at this key; it
 * only keeps the same token together, and the chain in it keeps the same address on two chains apart.
 */

/** Chains whose tokens can be demo traded: Solana, and the EVM chains DexScreener prices. */
export const isDemoChain = (chain: ChainId): boolean => chain === "solana" || (CHAINS[chain].kind === "evm" && Boolean(CHAINS[chain].dexScreener));

const TAG = 12;

/** The key for a token on an EVM chain, as base58 (the way the program's client writes an address). */
export function tokenKey(chain: ChainId, address: string): string {
  const id = new TextEncoder().encode(chain);
  if (id.length > TAG) throw new Error("That chain's name is too long for a token key.");
  if (!/^0x[0-9a-fA-F]{40}$/.test(address)) throw new Error("That isn't a token address on that chain.");
  const out = new Uint8Array(32);
  out.set(id, 0);
  for (let i = 0; i < 20; i++) out[TAG + i] = parseInt(address.slice(2 + i * 2, 4 + i * 2), 16);
  return encodeBase58(out);
}

/** The key the demo account keeps for a token on `chain`. */
export const demoTokenKey = (chain: ChainId, address: string): string => (chain === "solana" ? address : tokenKey(chain, address));

/**
 * The chain and address a demo account's token key stands for: an EVM chain and its (lowercase) address when the key is one, otherwise a Solana mint (the key itself).
 * A real Solana mint whose first bytes spell a chain's name, padded with zeros, would need 2^-96 luck.
 */
export function fromTokenKey(key: string): { chain: ChainId; address: string } {
  const bytes = decodeBase58(key);
  if (bytes?.length === 32) {
    const end = bytes.subarray(0, TAG).indexOf(0);
    const name = new TextDecoder().decode(bytes.subarray(0, end === -1 ? TAG : end));
    const padded = end !== -1 && bytes.subarray(end, TAG).every((b) => b === 0);
    if (padded && isChainId(name) && name !== "solana" && isDemoChain(name)) return { chain: name, address: `0x${[...bytes.subarray(TAG)].map((b) => b.toString(16).padStart(2, "0")).join("")}` };
  }
  return { chain: "solana", address: key };
}

/** A perp market's name as the program keeps it: UTF-8 in 32 bytes, padded with zeros. */
export function marketBytes(name: string): Uint8Array {
  const b = new TextEncoder().encode(name);
  if (b.length === 0 || b.length > 32) throw new Error("That market's name doesn't fit.");
  const out = new Uint8Array(32);
  out.set(b);
  return out;
}

/** A market's name back from the program's 32 bytes. */
export function marketName(bytes: Uint8Array): string {
  const end = bytes.indexOf(0);
  return new TextDecoder().decode(bytes.subarray(0, end === -1 ? bytes.length : end));
}

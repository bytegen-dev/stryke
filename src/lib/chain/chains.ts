import { isSolanaAddress } from "../base58.ts";

/**
 * The chains the CoTrader can read. Everything chain-specific lives here: what the chain's money is called, where its coin's price is found, how an address looks, which
 * stablecoins count as dollars on it, and where to send someone to look a wallet or a token up. The rest of the app works off a `ChainId` and asks this table, so adding a
 * chain is one entry, not a new branch in the engine.
 */

export type ChainId = "solana" | "ethereum" | "base" | "bnb" | "arbitrum" | "robinhood" | "elysium";

/** The family a chain belongs to: the two read paths the app knows (Helius for Solana, Alchemy for EVM). */
export type ChainKind = "solana" | "evm";

/** The money amounts on a chain are counted in: the chain's own coin, which is what its rules and figures use. */
export type NativeSymbol = "SOL" | "ETH" | "BNB" | "HYPE";

/** Where a coin's dollar price is looked up: a chain and a token on it (the wrapped coin, or the coin itself). */
export interface PriceRef {
  chain: ChainId;
  address: string;
}

/** A stablecoin on a chain. Each is worth about a dollar, so its amount is a dollar amount. */
export interface Stablecoin {
  symbol: string;
  address: string;
  /** How many decimals the token has on this chain (6 on most, but the Binance-Peg dollars on BNB Chain use 18). */
  decimals: number;
}

export interface Chain {
  id: ChainId;
  /** The name on screen. */
  label: string;
  kind: ChainKind;
  /** The money amounts on this chain are counted in. */
  native: { symbol: NativeSymbol; name: string; price: PriceRef };
  /** The host Alchemy serves this chain at ("eth-mainnet"), or null when it does not. */
  alchemyNetwork: string | null;
  /** The chain's own public RPC, for a chain Alchemy does not serve: it can say a balance, but not list a wallet's tokens or its history. Null when Alchemy serves the chain. */
  rpcUrl?: string | null;
  /** DexScreener's name for this chain, for token prices and details, or null when it does not index the chain yet. */
  dexScreener: string | null;
  /** GeckoTerminal's name for this chain, for candle history, or null when it does not index the chain yet. */
  gecko: string | null;
  /** The stablecoins on this chain, each worth about a dollar. */
  stables: Stablecoin[];
  /** A block explorer, or null when there is no public one to link. */
  explorer: string | null;
  /** The explorer's path for a wallet, a token and a transaction. */
  paths?: { address: string; token: string; tx: string };
  /** Quick shape check on an address, before anything is asked of the chain. */
  isAddress: (address: string) => boolean;
  /** An EVM chain's numeric id, which a wallet signs transactions for, or null (Solana, or a chain wallets cannot send on from here yet). */
  evmChainId: number | null;
  /** KyberSwap's name for this chain, which prices and builds swaps on it, or null when it does not swap there. */
  kyber: string | null;
}

const EVM_PATHS = { address: "address", token: "token", tx: "tx" };
const SOLANA_PATHS = { address: "account", token: "token", tx: "tx" };

const isEvmAddress = (s: string) => /^0x[0-9a-fA-F]{40}$/.test(s);

/** The address of a wrapped coin on a chain (WETH, WBNB), whose price is that chain's money's price. */
const wrapped = (chain: ChainId, address: string): PriceRef => ({ chain, address });

/** Every chain the app knows, by id. */
export const CHAINS: Record<ChainId, Chain> = {
  solana: {
    id: "solana",
    evmChainId: null,
    kyber: null,
    label: "Solana",
    kind: "solana",
    native: { symbol: "SOL", name: "Solana", price: wrapped("solana", "So11111111111111111111111111111111111111112") },
    alchemyNetwork: null, // read with Helius
    dexScreener: "solana",
    gecko: "solana",
    stables: [
      { symbol: "USDC", address: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", decimals: 6 },
      { symbol: "USDT", address: "Es9vMFrzaCERmJfrF4H2FYD4KCoNkY11McCe8BenwNYB", decimals: 6 },
    ],
    explorer: "https://solscan.io",
    paths: SOLANA_PATHS,
    isAddress: isSolanaAddress,
  },
  ethereum: {
    id: "ethereum",
    evmChainId: 1,
    kyber: "ethereum",
    label: "Ethereum",
    kind: "evm",
    native: { symbol: "ETH", name: "Ether", price: wrapped("ethereum", "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2") },
    alchemyNetwork: "eth-mainnet",
    dexScreener: "ethereum",
    gecko: "eth",
    stables: [
      { symbol: "USDC", address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48", decimals: 6 },
      { symbol: "USDT", address: "0xdAC17F958D2ee523a2206206994597C13D831ec7", decimals: 6 },
    ],
    explorer: "https://etherscan.io",
    paths: EVM_PATHS,
    isAddress: isEvmAddress,
  },
  base: {
    id: "base",
    evmChainId: 8453,
    kyber: "base",
    label: "Base",
    kind: "evm",
    native: { symbol: "ETH", name: "Ether", price: wrapped("base", "0x4200000000000000000000000000000000000006") },
    alchemyNetwork: "base-mainnet",
    dexScreener: "base",
    gecko: "base",
    stables: [{ symbol: "USDC", address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913", decimals: 6 }],
    explorer: "https://basescan.org",
    paths: EVM_PATHS,
    isAddress: isEvmAddress,
  },
  bnb: {
    id: "bnb",
    evmChainId: 56,
    kyber: "bsc",
    label: "BNB Chain",
    kind: "evm",
    native: { symbol: "BNB", name: "BNB", price: wrapped("bnb", "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c") },
    alchemyNetwork: "bnb-mainnet",
    dexScreener: "bsc",
    gecko: "bsc",
    stables: [
      { symbol: "USDT", address: "0x55d398326f99059fF775485246999027B3197955", decimals: 18 },
      { symbol: "USDC", address: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d", decimals: 18 },
    ],
    explorer: "https://bscscan.com",
    paths: EVM_PATHS,
    isAddress: isEvmAddress,
  },
  arbitrum: {
    id: "arbitrum",
    evmChainId: 42161,
    kyber: "arbitrum",
    label: "Arbitrum",
    kind: "evm",
    native: { symbol: "ETH", name: "Ether", price: wrapped("arbitrum", "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1") },
    alchemyNetwork: "arb-mainnet",
    dexScreener: "arbitrum",
    gecko: "arbitrum",
    stables: [
      { symbol: "USDC", address: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831", decimals: 6 },
      { symbol: "USDT", address: "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9", decimals: 6 },
    ],
    explorer: "https://arbiscan.io",
    paths: EVM_PATHS,
    isAddress: isEvmAddress,
  },
  robinhood: {
    id: "robinhood",
    evmChainId: null,
    kyber: null,
    label: "Robinhood Chain",
    kind: "evm",
    native: { symbol: "ETH", name: "Ether", price: wrapped("robinhood", "0x0000000000000000000000000000000000000000") },
    alchemyNetwork: "robinhood-mainnet",
    dexScreener: null, // DexScreener does not index it yet, so tokens there have no live price
    gecko: null, // nor does GeckoTerminal, so there is no candle history either
    stables: [], // no known dollar stablecoin to read yet
    explorer: "https://robinhoodchain.blockscout.com",
    paths: EVM_PATHS,
    isAddress: isEvmAddress,
  },
  elysium: {
    id: "elysium",
    evmChainId: null, // 99901; wallets cannot send on it from here yet
    kyber: null,
    label: "Elysium",
    kind: "evm",
    // Kinetiq's Hyperliquid layer 2 (settles to HyperEVM), whose gas is HYPE. HYPE is priced from Hyperliquid (see the rates route), so this reference is only a placeholder.
    native: { symbol: "HYPE", name: "HYPE", price: wrapped("elysium", "0x0000000000000000000000000000000000000000") },
    alchemyNetwork: null,
    rpcUrl: "https://rpc.elysium.kinetiq.xyz",
    dexScreener: null,
    gecko: null,
    stables: [],
    explorer: "https://elysium.kinetiq.xyz/explorer",
    paths: EVM_PATHS,
    isAddress: isEvmAddress,
  },
};

/** The chains, in the order they are offered. Solana first (it is the original), then the EVM chains. */
export const LIVE_CHAINS: Chain[] = [CHAINS.solana, CHAINS.ethereum, CHAINS.base, CHAINS.bnb, CHAINS.robinhood, CHAINS.arbitrum, CHAINS.elysium];

/** Chains that are planned but not built yet, shown as "coming soon". Listed here rather than as full chains: nothing can be watched on them. */
export const SOON_CHAINS: { id: string; label: string; note?: string }[] = [
  { id: "cardano", label: "Cardano" },
  { id: "hyperevm", label: "HyperEVM" },
  { id: "hyperliquid", label: "Hyperliquid", note: "spot" },
  { id: "hyperliquid-perps", label: "Hyperliquid perps" },
];

/** What a watch on a chain the app never heard of falls back to. */
export const DEFAULT_CHAIN: ChainId = "solana";

export const isChainId = (x: unknown): x is ChainId => typeof x === "string" && Object.prototype.hasOwnProperty.call(CHAINS, x);

/** The chain behind an id. */
export const chainOf = (id: ChainId): Chain => CHAINS[id];

/** Whether an address looks right for a chain, so a wrong one is refused before anything is asked. */
export const isAddressFor = (id: ChainId, address: string): boolean => chainOf(id).isAddress(address);

const traced = (c: Chain, path: keyof NonNullable<Chain["paths"]>, value: string): string | null => {
  if (!c.explorer || !c.paths) return null;
  return `${c.explorer}/${c.paths[path]}/${encodeURIComponent(value)}`;
};

/** Where to look a wallet up, or null when there is no explorer to send them to. */
export const addressUrl = (c: Chain, address: string): string | null => traced(c, "address", address);

/** Where to look a token up, or null when there is no explorer. */
export const tokenUrl = (c: Chain, mint: string): string | null => traced(c, "token", mint);

/** Where to look a transaction up, or null when there is no explorer. */
export const txUrl = (c: Chain, signature: string): string | null => traced(c, "tx", signature);

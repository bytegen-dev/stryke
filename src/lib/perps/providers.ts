/**
 * The places perps can be traded from here. Each provider has its own account and its own balance, live and demo: nothing carries over between them. Jupiter Perps on Solana
 * is the default. Strike Finance is live-only: it is traded with an API wallet and has no demo account.
 */
export const PERP_PROVIDERS = ["jupiter", "hyperliquid", "phoenix", "strike"] as const;
export type PerpProvider = (typeof PERP_PROVIDERS)[number];

export const DEFAULT_PROVIDER: PerpProvider = "jupiter";

/** Whether a provider can be traded on yet. */
export const providerReady = (_p: PerpProvider): boolean => true;

/** The providers a person can choose now, default first. */
export const CHOOSABLE: PerpProvider[] = PERP_PROVIDERS.filter(providerReady);

/** The provider a stored or sent value names, or null when it is not one that can be chosen. */
export function parseProvider(v: unknown): PerpProvider | null {
  return typeof v === "string" && (CHOOSABLE as string[]).includes(v) ? (v as PerpProvider) : null;
}

/** The key one provider's account is kept under, so two providers never share a balance or a position. Hyperliquid keeps its existing keys. */
export const accountKey = (accountId: string, provider: PerpProvider, wallet = ""): string => [accountId, provider === "hyperliquid" ? "" : provider, wallet.toLowerCase()].filter(Boolean).join(":");

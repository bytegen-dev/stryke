/** The sites a token can be traded on, each with the address of its page for the token. Axiom's page is keyed by the pool rather than the token, so it needs one. */
export interface Venue {
  label: string;
  logo: string;
  url: string;
}

export function venues(mint: string, pool: string | null | undefined): Venue[] {
  return [
    ...(pool ? [{ label: "Axiom", logo: "/logos/axiom.jpg", url: `https://axiom.trade/meme/${pool}` }] : []),
    { label: "GMGN", logo: "/logos/gmgn.png", url: `https://gmgn.ai/sol/token/${mint}` },
    { label: "Fomo", logo: "/logos/fomo.png", url: `https://fomo.family/tokens/solana/${mint}` },
    { label: "Pump.fun", logo: "/logos/pumpfun.png", url: `https://pump.fun/coin/${mint}` },
  ];
}

/** GMGN's name for each EVM chain it lists. */
const GMGN_EVM: Record<string, string> = { ethereum: "eth", base: "base", bnb: "bsc" };

/** Where an EVM token can be traded: GMGN, where it lists the chain. DexScreener is among the token's links. */
export function evmVenues(chain: string, address: string): Venue[] {
  const g = GMGN_EVM[chain];
  return g ? [{ label: "GMGN", logo: "/logos/gmgn.png", url: `https://gmgn.ai/${g}/token/${address}` }] : [];
}

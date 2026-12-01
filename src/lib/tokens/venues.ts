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

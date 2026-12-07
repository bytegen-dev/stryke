/** A token's page: `/token/<address>`, with `?chain=` for a token that is not on Solana (an address alone does not say which EVM chain it is on). */
export function tokenHref(mint: string, chain: string = "solana"): string {
  return chain === "solana" ? `/token/${mint}` : `/token/${mint}?chain=${chain}`;
}

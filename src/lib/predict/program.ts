/** The pm-AMM program on devnet (github.com/Mattdgn/pm-amm, MIT). */
export const PM_AMM = "8V872cTKfH1gC5zBvQhrQN2DXSmRNokPPjPsBE46MZNj";

/** pUSD, the test dollar the markets are traded in, has six decimals like the dollar. */
export const PUSD_UNIT = 1_000_000;
/** What the faucet gives in one go, in dollars. */
export const FAUCET_PUSD = 1_000;
/** The pool's own scale: the program keeps its numbers with 48 binary digits after the point. */
export const FIXED_ONE = 2 ** 48;
/** Market ids start here, well clear of the other markets on the program. */
export const MARKET_ID_BASE = 5_550_000n;
/** What the app puts in each market's pool when it opens it, in dollars. */
export const POOL_SEED_PUSD = 2_000;

/** The market id of a Polymarket question on the program: its own number, well clear of every other id. */
export const POLY_ID_BASE = 10_000_000_000n;

/** The demo account's program (anchor/programs/paper-trading), which runs on devnet only. */

/** Its address on devnet. The default is the one its source declares; a redeploy under another key sets NEXT_PUBLIC_PAPER_PROGRAM_ID. */
export const PAPER_PROGRAM_ID = process.env.NEXT_PUBLIC_PAPER_PROGRAM_ID || "CK5tcBAbDEuygUUD1VeCnaW9duBAp9PhLhhVey6PmPVz";

/** How long a signed price stays usable, in seconds. The program refuses one that runs past 300. */
export const QUOTE_TTL_SECONDS = 60;

/** Dollars in the demo account have 6 decimals: this is one dollar. */
export const USD_UNIT = 1_000_000;

/** What a demo account starts with: $10,000, with 6 decimals. It is only a number in the account. */
export const STARTING_BALANCE = 10_000_000_000n;
export const STARTING_USD = Number(STARTING_BALANCE) / USD_UNIT;

/** Prices are dollars per whole token (or coin) with 12 decimals; perp sizes are coins with 8. */
export const PRICE_SCALE = 1_000_000_000_000;
export const SIZE_SCALE = 100_000_000;

/** The most tokens held, and perp positions open, at once (anchor/programs/paper-trading/src/constants.rs). */
export const MAX_HOLDINGS = 20;

/**
 * The most decimal places the demo account counts a token in. Amounts are 64-bit on the program, so 18 places (most EVM tokens) would overflow at about 18 whole tokens;
 * 6 places holds up to 18 trillion of a token, and a millionth of even a $100,000 token is a tenth of a cent. The account needs no more than that, whatever the token's own.
 */
export const DEMO_DECIMALS = 6;
export const MAX_POSITIONS = 12;

/** Test SOL is counted in lamports. */
export const LAMPORTS_PER_SOL = 1_000_000_000;

/** The app's devnet RPC (signed-in, limited to a few reads). The demo account runs on devnet only. */
export const PAPER_RPC = "/api/paper/rpc";

/** Dollars with 6 decimals as a number of dollars. */
export const usd = (units: bigint): number => Number(units) / USD_UNIT;

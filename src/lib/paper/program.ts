/** The paper trading program (anchor/programs/paper-trading), which runs on devnet only. */

/** Its address on devnet. The default is the one its source declares; a redeploy under another key sets NEXT_PUBLIC_PAPER_PROGRAM_ID. */
export const PAPER_PROGRAM_ID = process.env.NEXT_PUBLIC_PAPER_PROGRAM_ID || "CK5tcBAbDEuygUUD1VeCnaW9duBAp9PhLhhVey6PmPVz";

/** How long a signed price stays usable, in seconds. The program refuses one that runs past 300. */
export const QUOTE_TTL_SECONDS = 60;

/** What every paper account starts with, in lamports (100 paper SOL). It is only a number in the account. */
export const STARTING_BALANCE_LAMPORTS = 100_000_000_000n;

export const LAMPORTS_PER_SOL = 1_000_000_000;

/** The app's devnet RPC (signed-in, limited to a few reads). Paper trading runs on devnet only. */
export const PAPER_RPC = "/api/paper/rpc";

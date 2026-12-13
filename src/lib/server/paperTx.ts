import { getBase64Encoder, getCompiledTransactionMessageDecoder, getTransactionDecoder } from "@solana/kit";
import { MEMO_PROGRAM } from "../chain/memo.ts";
import { PAPER_PROGRAM_ID } from "../paper/program.ts";
import { PM_AMM } from "../predict/program.ts";

/** The programs a paper trading transaction calls at the top level: the paper program, and the chain's ed25519 check that carries the server's signed price. */
const ALLOWED = new Set([PAPER_PROGRAM_ID, "Ed25519SigVerify111111111111111111111111111"]);
/** A Predict trade also makes the token accounts it needs (the associated token program) and moves the tokens (the token program), but only beside a call to the pm-AMM program. */
const PREDICT_COMPANIONS = new Set(["TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA", "ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL"]);

/**
 * Whether a signed transaction (base64) is one paper trading or Predict makes: no bigger than the chain allows, one to three instructions, every one of them to the paper program
 * or the ed25519 check, and after them at most one memo saying what the trade is (never on its own). The devnet route passes on only these, so it cannot be used to send anything else through the app's RPC.
 */
export function isPaperTransaction(base64: string): boolean {
  try {
    const bytes = getBase64Encoder().encode(base64);
    if (bytes.length === 0 || bytes.length > 1232) return false;
    const message = getCompiledTransactionMessageDecoder().decode(getTransactionDecoder().decode(bytes).messageBytes);
    const programs = message.instructions.map((ix) => message.staticAccounts[ix.programAddressIndex] as string);
    // A Predict trade: at most six instructions, one or more of them to the pm-AMM program, the rest the accounts and tokens it needs.
    if (programs.includes(PM_AMM)) return programs.length <= 6 && programs.every((p) => p === PM_AMM || p === MEMO_PROGRAM || PREDICT_COMPANIONS.has(p));
    const calls = programs.filter((p) => p !== MEMO_PROGRAM);
    if (programs.length - calls.length > 1 || calls.length < 1 || calls.length > 3) return false;
    // A memo only travels with a call to the paper program.
    if (calls.length < programs.length && !calls.includes(PAPER_PROGRAM_ID)) return false;
    return calls.every((p) => ALLOWED.has(p));
  } catch {
    return false;
  }
}

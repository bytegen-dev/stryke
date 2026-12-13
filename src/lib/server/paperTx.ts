import { getBase64Encoder, getCompiledTransactionMessageDecoder, getTransactionDecoder } from "@solana/kit";
import { MEMO_PROGRAM } from "../chain/memo.ts";
import { PAPER_PROGRAM_ID } from "../paper/program.ts";

/** The programs a paper trading transaction calls at the top level: the paper program, and the chain's ed25519 check that carries the server's signed price. */
const ALLOWED = new Set([PAPER_PROGRAM_ID, "Ed25519SigVerify111111111111111111111111111"]);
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
    const calls = programs.filter((p) => p !== MEMO_PROGRAM);
    if (programs.length - calls.length > 1 || calls.length < 1 || calls.length > 3) return false;
    // A memo only travels with a call to the paper program.
    if (calls.length < programs.length && !calls.includes(PAPER_PROGRAM_ID)) return false;
    return calls.every((p) => ALLOWED.has(p));
  } catch {
    return false;
  }
}

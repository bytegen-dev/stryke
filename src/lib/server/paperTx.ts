import { getBase64Encoder, getCompiledTransactionMessageDecoder, getTransactionDecoder } from "@solana/kit";
import { PAPER_PROGRAM_ID } from "../paper/program.ts";

/** The programs a paper trading transaction calls at the top level: the paper program, and the chain's ed25519 check that carries the server's signed price. */
const ALLOWED = new Set([PAPER_PROGRAM_ID, "Ed25519SigVerify111111111111111111111111111"]);

/**
 * Whether a signed transaction (base64) is one paper trading makes: no bigger than the chain allows, one to three instructions, and every one of them to the paper program
 * or the ed25519 check. The devnet route passes on only these, so it cannot be used to send anything else through the app's RPC.
 */
export function isPaperTransaction(base64: string): boolean {
  try {
    const bytes = getBase64Encoder().encode(base64);
    if (bytes.length === 0 || bytes.length > 1232) return false;
    const message = getCompiledTransactionMessageDecoder().decode(getTransactionDecoder().decode(bytes).messageBytes);
    if (message.instructions.length < 1 || message.instructions.length > 3) return false;
    return message.instructions.every((ix) => ALLOWED.has(message.staticAccounts[ix.programAddressIndex]));
  } catch {
    return false;
  }
}

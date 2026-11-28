import { address, appendTransactionMessageInstructions, compileTransaction, createNoopSigner, createSolanaRpc, createTransactionMessage, getBase64Encoder, getBase64EncodedWireTransaction, pipe, setTransactionMessageFeePayer, setTransactionMessageLifetimeUsingBlockhash, type Instruction } from "@solana/kit";
import { getTransferSolInstruction } from "@solana-program/system";
import { TOKEN_PROGRAM_ADDRESS, findAssociatedTokenPda, getCreateAssociatedTokenIdempotentInstruction, getTransferCheckedInstruction } from "@solana-program/token";

/** The RPC endpoint used to fetch a recent blockhash for client-built transactions. Falls back to the public mainnet cluster. */
const SOLANA_RPC_URL = process.env.NEXT_PUBLIC_SOLANA_RPC_URL ?? "https://api.mainnet-beta.solana.com";

/** How to build a transfer: native SOL (no mint) or an SPL token. */
export interface TransferInput {
  /** The sender's address (must be the wallet connected for signing). */
  from: string;
  /** The recipient's address. */
  to: string;
  /** The amount, in the token's natural units (e.g. 1.5 SOL, 100 USDC). */
  amount: number;
  /** The SPL token mint, or undefined for native SOL. */
  mint?: string;
  /** The token's decimals (required for SPL transfers; ignored for SOL). */
  decimals?: number;
}

/**
 * Builds a Solana transfer transaction as raw wire bytes, ready for a wallet to sign and send. For SPL tokens it also creates the recipient's associated token
 * account (idempotently) when it does not exist yet.
 */
export async function buildTransferTx(input: TransferInput): Promise<Uint8Array> {
  const from = address(input.from);
  const to = address(input.to);
  const payer = createNoopSigner(from);

  const rpc = createSolanaRpc(SOLANA_RPC_URL);
  const { value: latest } = await rpc.getLatestBlockhash().send();

  // Build the instructions first (some need the associated token accounts, which are derived asynchronously).
  const instructions: Instruction[] = [];
  if (!input.mint) {
    // Native SOL: amount is in SOL, convert to lamports.
    const lamports = Math.round(input.amount * 1e9);
    instructions.push(getTransferSolInstruction({ source: payer, destination: to, amount: lamports }));
  } else {
    const mint = address(input.mint);
    const decimals = input.decimals ?? 6;
    const [fromAta] = await findAssociatedTokenPda({ mint, owner: from, tokenProgram: TOKEN_PROGRAM_ADDRESS });
    const [toAta] = await findAssociatedTokenPda({ mint, owner: to, tokenProgram: TOKEN_PROGRAM_ADDRESS });
    // Create the destination ATA if needed (idempotent: no-op when it already exists).
    instructions.push(getCreateAssociatedTokenIdempotentInstruction({ payer, ata: toAta, owner: to, mint }));
    // amount is in the token's units; convert to the smallest unit (e.g. 6 decimals for USDC).
    const raw = Math.round(input.amount * 10 ** decimals);
    instructions.push(getTransferCheckedInstruction({ source: fromAta, mint, destination: toAta, authority: payer, amount: raw, decimals }));
  }

  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(from, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(latest, m),
    (m) => appendTransactionMessageInstructions(instructions, m),
  );

  const tx = compileTransaction(message);
  const base64 = getBase64EncodedWireTransaction(tx);
  // getBase64Encoder turns a base64 string into its raw bytes.
  return Uint8Array.from(getBase64Encoder().encode(base64));
}

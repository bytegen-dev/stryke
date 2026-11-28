import { address, appendTransactionMessageInstructions, compileTransaction, createNoopSigner, createSolanaRpc, createTransactionMessage, getBase64Encoder, getBase64EncodedWireTransaction, pipe, setTransactionMessageFeePayer, setTransactionMessageLifetimeUsingBlockhash, type Instruction } from "@solana/kit";
import { getTransferSolInstruction } from "@solana-program/system";
import { TOKEN_PROGRAM_ADDRESS, findAssociatedTokenPda, getCreateAssociatedTokenIdempotentInstruction, getTransferCheckedInstruction } from "@solana-program/token";

/** The RPC endpoint used to fetch a recent blockhash for client-built transactions. Falls back to the public mainnet cluster. */
const SOLANA_RPC_URL = process.env.NEXT_PUBLIC_SOLANA_RPC_URL ?? "/api/wallet/solana-rpc";
const TOKEN_2022_PROGRAM_ID = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";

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
  tokenProgram?: "token" | "token-2022";
}

export interface TransferRecipient {
  to: string;
  amount: number;
}

export interface TransferBatchInput {
  from: string;
  recipients: TransferRecipient[];
  mint?: string;
  decimals?: number;
  tokenProgram?: "token" | "token-2022";
}

/**
 * Builds a Solana transfer transaction as raw wire bytes, ready for a wallet to sign and send. For SPL tokens it also creates the recipient's associated token
 * account (idempotently) when it does not exist yet.
 */
export async function buildTransferTx(input: TransferInput): Promise<Uint8Array> {
  return buildTransferBatchTx({ ...input, recipients: [{ to: input.to, amount: input.amount }] });
}

/** Builds one atomic transaction that sends the same token to up to five recipients. */
export async function buildTransferBatchTx(input: TransferBatchInput): Promise<Uint8Array> {
  if (input.recipients.length < 1 || input.recipients.length > 5) throw new Error("Choose between one and five recipients.");
  const from = address(input.from);
  const payer = createNoopSigner(from);

  const rpc = createSolanaRpc(SOLANA_RPC_URL);
  const { value: latest } = await rpc.getLatestBlockhash().send();

  const instructions: Instruction[] = [];
  const mintInfo = input.mint ? await readMintInfo(input.mint) : undefined;
  if (mintInfo && input.tokenProgram && input.tokenProgram !== mintInfo.program) throw new Error("The selected token program does not match this mint.");
  if (mintInfo && input.decimals !== undefined && input.decimals !== mintInfo.decimals) throw new Error("The selected token decimals do not match this mint.");
  for (const recipient of input.recipients) {
    if (!Number.isFinite(recipient.amount) || recipient.amount <= 0) throw new Error("Each recipient needs an amount greater than zero.");
    const to = address(recipient.to);
    if (!input.mint) {
      const lamports = Math.round(recipient.amount * 1e9);
      if (!Number.isSafeInteger(lamports) || lamports < 1) throw new Error("That SOL amount is too small or too large to send.");
      instructions.push(getTransferSolInstruction({ source: payer, destination: to, amount: lamports }));
    } else {
      const mint = address(input.mint);
      const programAddress = mintInfo?.program === "token-2022" ? address(TOKEN_2022_PROGRAM_ID) : TOKEN_PROGRAM_ADDRESS;
      const decimals = mintInfo?.decimals ?? 6;
      if (!Number.isInteger(decimals) || decimals < 0 || decimals > 18) throw new Error("The token's decimal count is invalid.");
      const [fromAta] = await findAssociatedTokenPda({ mint, owner: from, tokenProgram: programAddress });
      const [toAta] = await findAssociatedTokenPda({ mint, owner: to, tokenProgram: programAddress });
      instructions.push(getCreateAssociatedTokenIdempotentInstruction({ payer, ata: toAta, owner: to, mint, tokenProgram: programAddress }));
      const raw = Math.round(recipient.amount * 10 ** decimals);
      if (!Number.isSafeInteger(raw) || raw < 1) throw new Error("That token amount is too small or too large to send.");
      instructions.push(getTransferCheckedInstruction({ source: fromAta, mint, destination: toAta, authority: payer, amount: raw, decimals }, { programAddress }));
    }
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

async function readMintInfo(mint: string): Promise<{ program: "token" | "token-2022"; decimals: number }> {
  const response = await fetch(SOLANA_RPC_URL, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "getAccountInfo", params: [mint, { encoding: "base64", commitment: "confirmed" }] }),
    cache: "no-store",
  });
  const body = (await response.json().catch(() => ({}))) as { result?: { value?: { owner?: string; data?: [string, string] } | null } };
  const account = body.result?.value;
  if (!response.ok || !account?.owner || !account.data?.[0]) throw new Error("Could not identify this token's Solana mint.");
  const program = account.owner === TOKEN_PROGRAM_ADDRESS ? "token" : account.owner === TOKEN_2022_PROGRAM_ID ? "token-2022" : null;
  if (!program) throw new Error("This mint is not a transferable SPL token.");
  const data = Uint8Array.from(atob(account.data[0]), (character) => character.charCodeAt(0));
  const decimals = data[44];
  if (decimals === undefined || decimals > 18) throw new Error("Could not read this token's decimals.");
  return { program, decimals };
}

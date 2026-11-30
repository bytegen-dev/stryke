import { address, appendTransactionMessageInstructions, compileTransaction, createNoopSigner, createSolanaRpc, createTransactionMessage, getBase64Encoder, getBase64EncodedWireTransaction, pipe, setTransactionMessageFeePayer, setTransactionMessageLifetimeUsingBlockhash, type Address, type Instruction } from "@solana/kit";
import { getUserBuyTokenInstructionAsync } from "./generated/instructions/userBuyToken";
import { getUserInitAccountInstructionAsync } from "./generated/instructions/userInitAccount";
import { getUserResetAccountInstructionAsync } from "./generated/instructions/userResetAccount";
import { getUserSellTokenInstructionAsync } from "./generated/instructions/userSellToken";
import { PAPER_RPC } from "./account.ts";
import { ed25519Instruction } from "./ed25519.ts";
import type { PaperSide } from "./message.ts";
import { PAPER_PROGRAM_ID } from "./program.ts";
import type { SignedPrice } from "./signedPrice.ts";

/** The network paper trades are sent on, as a wallet names it. */
export const PAPER_CHAIN = "solana:devnet";
const programAddress = address(PAPER_PROGRAM_ID);

async function compile(feePayer: Address, instructions: Instruction[]): Promise<Uint8Array> {
  const rpc = createSolanaRpc(PAPER_RPC);
  const { value: latest } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(feePayer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(latest, m),
    (m) => appendTransactionMessageInstructions(instructions, m),
  );
  const base64 = getBase64EncodedWireTransaction(compileTransaction(message));
  return Uint8Array.from(getBase64Encoder().encode(base64));
}

const signerFor = (trader: string) => createNoopSigner(address(trader));

/** Opens the wallet's paper account. */
export async function buildInitAccountTx(trader: string): Promise<Uint8Array> {
  return compile(address(trader), [await getUserInitAccountInstructionAsync({ trader: signerFor(trader) }, { programAddress })]);
}

/** Starts the paper account over: no positions, the full starting balance. */
export async function buildResetTx(trader: string): Promise<Uint8Array> {
  return compile(address(trader), [await getUserResetAccountInstructionAsync({ trader: signerFor(trader) }, { programAddress })]);
}

/** A buy or sell at a signed price: the server's signature, then the trade. `tokenAmount` is in the token's smallest unit. */
export async function buildTradeTx(o: { trader: string; side: PaperSide; tokenAmount: bigint; price: SignedPrice }): Promise<Uint8Array> {
  const quote = { mint: address(o.price.mint), decimals: o.price.decimals, priceLamports: o.price.priceLamports, expiresAt: BigInt(o.price.expiresAt) };
  const input = { trader: signerFor(o.trader), tokenAmount: o.tokenAmount, quote };
  const trade = o.side === "buy" ? await getUserBuyTokenInstructionAsync(input, { programAddress }) : await getUserSellTokenInstructionAsync(input, { programAddress });
  return compile(address(o.trader), [ed25519Instruction(o.price), trade]);
}

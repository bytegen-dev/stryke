import { address, appendTransactionMessageInstructions, createKeyPairSignerFromPrivateKeyBytes, createSolanaRpc, createTransactionMessage, getBase64EncodedWireTransaction, pipe, setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash, signTransactionMessageWithSigners, type Instruction, type KeyPairSigner } from "@solana/kit";
import { rpcEndpoint } from "../server/solanaRpcProxy.ts";
import { ed25519Instruction } from "./ed25519.ts";
import { buildClaimMessage } from "./message.ts";
import { PAPER_PROGRAM_ID, QUOTE_TTL_SECONDS } from "./program.ts";
import { priceSigner } from "./signer.ts";
import { getUserClaimTestSolInstructionAsync } from "./generated/instructions/userClaimTestSol";
import { fetchMaybeGlobalConfig } from "./generated/accounts/globalConfig";
import { findClaimRecordPda } from "./generated/pdas/claimRecord";
import { findConfigPda } from "./generated/pdas/config";
import { findVaultPda } from "./generated/pdas/vault";

/** What one wallet gets, in lamports (the program's CLAIM_LAMPORTS): 0.05 test SOL. */
export const CLAIM_LAMPORTS = 50_000_000n;
const programAddress = address(PAPER_PROGRAM_ID);
const SYSTEM_PROGRAM = "11111111111111111111111111111111";
/** Enough for the fee and the claim record's rent, with room to spare: 0.01 SOL. */
const PAYER_FLOOR = 10_000_000n;

/**
 * The key that pays for claims (PAPER_RELAYER_SEED, a 32-byte seed as base64; `pnpm paper:key` makes one). A new wallet holds nothing to pay a transaction fee with, so this
 * pays the fee and the claim record's rent, and holds only a little test SOL for that: the test SOL that is given out is in the program's vault. Null when it is not set.
 */
export async function relayer(): Promise<KeyPairSigner | null> {
  const seed = process.env.PAPER_RELAYER_SEED ? Buffer.from(process.env.PAPER_RELAYER_SEED.trim(), "base64") : null;
  if (!seed || seed.length !== 32) return null;
  return createKeyPairSignerFromPrivateKeyBytes(new Uint8Array(seed), true);
}

/** What asking for test SOL can do right now for a wallet. */
export type ClaimState = "available" | "claimed" | "empty" | "limit" | "off" | "other";

/** The program's day: this many claims in this many seconds, over everyone (DAILY_CLAIM_LIMIT and CLAIM_WINDOW_SECS in the program). */
const DAILY_CLAIM_LIMIT = 50;
const CLAIM_WINDOW_SECONDS = 86_400;

const rpc = () => createSolanaRpc(rpcEndpoint("devnet"));

/** Whether the wallet can claim: it has not, the vault can cover it, and the server has its keys. */
export async function claimState(wallet: string): Promise<ClaimState> {
  const payer = await relayer();
  if (!priceSigner() || !payer) return "off";
  const r = rpc();
  const [record] = await findClaimRecordPda({ trader: address(wallet) }, { programAddress });
  const [vault] = await findVaultPda({ programAddress });
  const [configAddress] = await findConfigPda({ programAddress });
  const [info, balance, keep, config, payerInfo] = await Promise.all([
    r.getAccountInfo(record, { encoding: "base64", commitment: "confirmed" }).send(),
    r.getBalance(vault, { commitment: "confirmed" }).send(),
    r.getMinimumBalanceForRentExemption(0n).send(),
    fetchMaybeGlobalConfig(r, configAddress, { commitment: "confirmed" }),
    r.getAccountInfo(payer.address, { encoding: "base64", dataSlice: { offset: 0, length: 0 }, commitment: "confirmed" }).send(),
  ]);
  if (info.value) return "claimed";
  // The fee payer has to be a plain wallet with a little SOL: the network refuses any other account as a fee payer, so the claim would fail after the person signed.
  if (!payerInfo.value || payerInfo.value.owner !== SYSTEM_PROGRAM || payerInfo.value.lamports < PAYER_FLOOR) {
    console.error(`paper claims are off: the fee payer ${payer.address} ${!payerInfo.value ? "has no SOL" : payerInfo.value.owner !== SYSTEM_PROGRAM ? "is not a plain wallet" : "is nearly out of SOL"} on devnet`);
    return "off";
  }
  if (config.exists) {
    const now = Math.floor(Date.now() / 1000);
    if (now - Number(config.data.claimsWindowStart) < CLAIM_WINDOW_SECONDS && config.data.claimsInWindow >= DAILY_CLAIM_LIMIT) return "limit";
  }
  return balance.value >= CLAIM_LAMPORTS + keep ? "available" : "empty";
}

/** Sends the claim for a wallet: the server's approval of that wallet, then the program's claim, paid for by the relayer. Returns the transaction's signature. */
export async function sendClaim(wallet: string): Promise<string> {
  const signer = priceSigner();
  const payer = await relayer();
  if (!signer || !payer) throw new Error("Test SOL isn't available right now.");
  const expiresAt = BigInt(Math.floor(Date.now() / 1000) + QUOTE_TTL_SECONDS);
  const message = buildClaimMessage({ programId: PAPER_PROGRAM_ID, trader: wallet, expiresAt });
  const approval = ed25519Instruction({ signer: signer.address, signature: signer.sign(message), message });
  const claim = await getUserClaimTestSolInstructionAsync({ payer, trader: address(wallet), expiresAt }, { programAddress });

  return sendAsRelayer(payer, [approval, claim], "The test SOL couldn't be sent.", "The test SOL is taking too long. Check your balance in a minute.");
}

/** Sends instructions on devnet, signed and paid for by the relayer, and waits until the network has taken them. */
export async function sendAsRelayer(payer: KeyPairSigner, instructions: Instruction[], failed: string, slow: string): Promise<string> {
  const r = rpc();
  const { value: latest } = await r.getLatestBlockhash({ commitment: "confirmed" }).send();
  const transaction = await signTransactionMessageWithSigners(
    pipe(
      createTransactionMessage({ version: 0 }),
      (m) => setTransactionMessageFeePayerSigner(payer, m),
      (m) => setTransactionMessageLifetimeUsingBlockhash(latest, m),
      (m) => appendTransactionMessageInstructions(instructions, m),
    ),
  );
  const signature = await r.sendTransaction(getBase64EncodedWireTransaction(transaction), { encoding: "base64", preflightCommitment: "confirmed" }).send();
  for (let i = 0; i < 60; i++) {
    const { value } = await r.getSignatureStatuses([signature]).send();
    const s = value[0];
    if (s?.err) throw new Error(failed);
    if (s?.confirmationStatus === "confirmed" || s?.confirmationStatus === "finalized") return signature;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(slow);
}

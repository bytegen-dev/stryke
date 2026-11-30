import { address, type Instruction } from "@solana/kit";
import { decodeBase58 } from "../base58.ts";
import type { SignedPrice } from "./signedPrice.ts";

const ED25519_PROGRAM = address("Ed25519SigVerify111111111111111111111111111");

/**
 * The instruction that carries the server's signature, in the form the chain's ed25519 program checks: one signature, whose key, signature and message are all inside this
 * instruction (the paper program refuses one that points anywhere else). It goes right before the trade.
 */
export function ed25519Instruction(p: Pick<SignedPrice, "signer" | "signature" | "message">): Instruction {
  const publicKey = decodeBase58(p.signer);
  if (publicKey?.length !== 32 || p.signature.length !== 64) throw new Error("The price couldn't be used. Try again.");
  const publicKeyAt = 16;
  const signatureAt = publicKeyAt + 32;
  const messageAt = signatureAt + 64;
  const data = new Uint8Array(messageAt + p.message.length);
  const view = new DataView(data.buffer);
  data[0] = 1; // one signature
  // Where the signature, key and message are, and which instruction holds each: 0xffff is "this one".
  const fields = [signatureAt, 0xffff, publicKeyAt, 0xffff, messageAt, p.message.length, 0xffff];
  fields.forEach((v, i) => view.setUint16(2 + i * 2, v, true));
  data.set(publicKey, publicKeyAt);
  data.set(p.signature, signatureAt);
  data.set(p.message, messageAt);
  return { programAddress: ED25519_PROGRAM, data };
}

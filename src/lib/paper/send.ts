import { encodeBase58 } from "../base58.ts";
import { PAPER_RPC } from "./account.ts";

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

/** Sends a signed transaction on devnet through the app's route, for a wallet that signs but does not send. Returns its signature, or throws what went wrong in plain words. */
export async function sendSignedPaperTx(signed: Uint8Array): Promise<string> {
  const res = await fetch(PAPER_RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "sendTransaction", params: [toBase64(signed), { encoding: "base64", preflightCommitment: "confirmed" }] }),
    cache: "no-store",
  });
  const j = (await res.json().catch(() => ({}))) as { result?: string; error?: { message?: string; data?: { logs?: string[] } } };
  if (!res.ok || j.error || !j.result) {
    const logs = j.error?.data?.logs?.join(" ") ?? "";
    throw new Error(`${j.error?.message ?? "The transaction couldn't be sent."} ${logs}`.trim());
  }
  return j.result;
}

/** The first signature of a signed transaction (the fee payer's), which is the transaction's own id, as text. */
export function signatureOf(signed: Uint8Array): string {
  return encodeBase58(signed.slice(1, 65));
}

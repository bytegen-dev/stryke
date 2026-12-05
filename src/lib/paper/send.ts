import { encodeBase58 } from "../base58.ts";
import { PAPER_RPC } from "./program.ts";

const toBase64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));

/** Asks the test network to take a signed transaction once: its signature, or what went wrong (with the program's log, if any). */
async function sendOnce(signed: Uint8Array): Promise<{ ok: true; signature: string } | { ok: false; error: string }> {
  const res = await fetch(PAPER_RPC, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "sendTransaction", params: [toBase64(signed), { encoding: "base64", preflightCommitment: "confirmed" }] }),
    cache: "no-store",
  });
  const j = (await res.json().catch(() => ({}))) as { result?: string; error?: { message?: string; data?: { logs?: string[] } } };
  if (res.ok && !j.error && j.result) return { ok: true, signature: j.result };
  const logs = j.error?.data?.logs?.join(" ") ?? "";
  return { ok: false, error: `${j.error?.message ?? "The transaction couldn't be sent."} ${logs}`.trim() };
}

/** How many times a transaction is offered when the network's node hasn't seen its blockhash yet, and how long to wait between. */
const BLOCKHASH_TRIES = 5;
const BLOCKHASH_WAIT_MS = 1_000;

/**
 * Sends a signed transaction on devnet through the app's route, for a wallet that signs but does not send. Returns its signature, or throws what went wrong in plain words.
 *
 * The network's RPC is a pool of nodes: the blockhash can come from one that is a slot or two ahead of the one that checks the transaction, which then answers "Blockhash not
 * found". The same signed transaction is offered again a few times, a second apart. It cannot run twice: it has one signature, and the network takes it once.
 */
export async function sendSignedPaperTx(signed: Uint8Array, wait: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms))): Promise<string> {
  let last = "";
  for (let i = 0; i < BLOCKHASH_TRIES; i++) {
    const out = await sendOnce(signed);
    if (out.ok) return out.signature;
    last = out.error;
    if (!/blockhash not found/i.test(last)) break;
    if (i < BLOCKHASH_TRIES - 1) await wait(BLOCKHASH_WAIT_MS);
  }
  throw new Error(last);
}

/** The first signature of a signed transaction (the fee payer's), which is the transaction's own id, as text. */
export function signatureOf(signed: Uint8Array): string {
  return encodeBase58(signed.slice(1, 65));
}

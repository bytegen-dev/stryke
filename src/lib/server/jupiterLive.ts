import { createHash } from "node:crypto";
import { address, appendTransactionMessageInstructions, compileTransaction, createTransactionMessage, getBase64EncodedWireTransaction, getBase58Decoder, pipe, setTransactionMessageFeePayer, setTransactionMessageLifetimeUsingBlockhash, type Address, type Instruction } from "@solana/kit";
import { solanaRpc } from "../chain/solanaRpc.ts";
import { CUSTODY, JLP_POOL, JUPITER_PERPS_PROGRAM, parsePosition, USDC_MINT, type LivePosition } from "../perps/jupiterLive.ts";

const b58 = getBase58Decoder();
const disc = (name: string) => b58.decode(createHash("sha256").update(`account:${name}`).digest().subarray(0, 8));

/** Live Jupiter trading is on unless the server turns it off (JUPITER_LIVE_TRADING=0): it moves real money, so every order is capped and checked against the network first. */
export const liveEnabled = () => process.env.JUPITER_LIVE_TRADING !== "0";

/** The most one order may put in as margin while this is experimental, in USDC. */
export const maxOrderUsd = () => {
  const n = Number(process.env.JUPITER_LIVE_MAX_USD);
  return Number.isFinite(n) && n > 0 ? n : 250;
};

interface RawAccount {
  pubkey: string;
  account: { data: [string, string] };
}

/** The wallet's open positions in the pool's three markets, and how many of its requests are waiting for Jupiter's keeper to fill them. */
export async function readWallet(wallet: string): Promise<{ positions: LivePosition[]; pending: number; usdc: number; sol: number } | null> {
  const owner = [{ memcmp: { offset: 8, bytes: wallet } }, { memcmp: { offset: 40, bytes: JLP_POOL } }];
  const [pos, req, bal, tokens] = await Promise.all([
    solanaRpc<RawAccount[]>("mainnet", "getProgramAccounts", [JUPITER_PERPS_PROGRAM, { encoding: "base64", filters: [{ memcmp: { offset: 0, bytes: disc("Position") } }, ...owner] }], 15_000),
    solanaRpc<RawAccount[]>("mainnet", "getProgramAccounts", [JUPITER_PERPS_PROGRAM, { encoding: "base64", dataSlice: { offset: 0, length: 0 }, filters: [{ memcmp: { offset: 0, bytes: disc("PositionRequest") } }, { memcmp: { offset: 8, bytes: wallet } }] }], 15_000),
    solanaRpc<{ value: number }>("mainnet", "getBalance", [wallet]),
    solanaRpc<{ value: { account: { data: { parsed: { info: { tokenAmount: { uiAmount: number | null } } } } } }[] }>("mainnet", "getTokenAccountsByOwner", [wallet, { mint: USDC_MINT }, { encoding: "jsonParsed" }]),
  ]);
  if (!pos || !bal) return null;
  const positions = pos.map((a) => parsePosition(a.pubkey, Buffer.from(a.account.data[0], "base64"))).filter((p): p is LivePosition => p !== null && p.sizeUsd > 0);
  return { positions, pending: req?.length ?? 0, usdc: tokens?.value.reduce((s, t) => s + (t.account.data.parsed.info.tokenAmount.uiAmount ?? 0), 0) ?? 0, sol: bal.value / 1e9 };
}

const COMPUTE_BUDGET = address("ComputeBudget111111111111111111111111111111");
const computeLimit = (units: number): Instruction => ({ programAddress: COMPUTE_BUDGET, data: Uint8Array.of(2, units & 255, (units >> 8) & 255, (units >> 16) & 255, (units >> 24) & 255) });

export interface Built {
  /** The transaction for the wallet to sign, as base64, with the fee payer's signature still empty. */
  tx: string;
  simulation: { ok: boolean; error: string | null; unitsConsumed: number | null };
}

/** Compiles the instructions into a transaction for `payer` and runs it against the network without signing, so a refusal is known before the wallet is asked. */
export async function buildAndSimulate(payer: string, instructions: Instruction[]): Promise<Built | null> {
  const latest = await solanaRpc<{ value: { blockhash: string; lastValidBlockHeight: number } }>("mainnet", "getLatestBlockhash", [{ commitment: "confirmed" }]);
  if (!latest) return null;
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayer(address(payer) as Address, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash({ blockhash: latest.value.blockhash as never, lastValidBlockHeight: BigInt(latest.value.lastValidBlockHeight) }, m),
    (m) => appendTransactionMessageInstructions([computeLimit(400_000), ...instructions], m),
  );
  const tx = getBase64EncodedWireTransaction(compileTransaction(message));
  const sim = await solanaRpc<{ value: { err: unknown; unitsConsumed?: number; logs?: string[] | null } }>("mainnet", "simulateTransaction", [tx, { encoding: "base64", sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed" }], 15_000);
  if (!sim) return { tx, simulation: { ok: false, error: "Couldn't check the order with the network.", unitsConsumed: null } };
  return { tx, simulation: { ok: sim.value.err === null, error: sim.value.err === null ? null : explain(sim.value.err, sim.value.logs ?? []), unitsConsumed: sim.value.unitsConsumed ?? null } };
}

/** What a failed simulation means in a trader's words, from the program's log lines. */
export function explain(err: unknown, logs: string[]): string {
  const text = logs.join("\n");
  if (/insufficient funds|custom program error: 0x1\b/i.test(text) || JSON.stringify(err).includes("InsufficientFunds")) return "Not enough USDC or SOL in this wallet for the order and the network fee.";
  if (/AccountNotFound/.test(JSON.stringify(err))) return "This wallet has no SOL to pay the network fee.";
  if (/slippage/i.test(text)) return "The price moved too far. Try again.";
  return "Jupiter's program refused this order. Nothing was sent.";
}

export { CUSTODY };

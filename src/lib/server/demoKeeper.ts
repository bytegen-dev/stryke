import { address, appendTransactionMessageInstructions, createSolanaRpc, createTransactionMessage, getBase58Decoder, getBase64Encoder, getBase64EncodedWireTransaction, pipe, setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash, signTransactionMessageWithSigners, type Instruction } from "@solana/kit";
import { marketName } from "../paper/book.ts";
import { ed25519Instruction } from "../paper/ed25519.ts";
import { DEMO_ACCOUNT_DISCRIMINATOR, getDemoAccountDecoder } from "../paper/generated/accounts/demoAccount";
import { getKeeperSettlePerpInstruction } from "../paper/generated/instructions/keeperSettlePerp";
import { findConfigPda } from "../paper/generated/pdas/config";
import { demoPerpsAccount } from "../paper/perps.ts";
import { signPerpPrice } from "../paper/perpPrice.ts";
import { perpFromChain, type PaperAccountView } from "../paper/positions.ts";
import { PAPER_PROGRAM_ID } from "../paper/program.ts";
import { relayer } from "../paper/relayer.ts";
import { priceSigner } from "../paper/signer.ts";
import { perpQuoteArgs } from "../paper/tx.ts";
import type { PerpMarket } from "../perps/markets.ts";
import { getVenueMarkets } from "../perps/venues.ts";
import { settle } from "../perps/paper.ts";
import { solanaEndpoint } from "../chain/solanaRpc.ts";

const programAddress = address(PAPER_PROGRAM_ID);
const INSTRUCTIONS_SYSVAR = address("Sysvar1nstructions1111111111111111111111111");
/** Funding is brought up to date at least this often, in seconds, even when nothing else is due. */
const FUNDING_EVERY_S = 3_600;
/** Settles sent in one transaction: each is a signature and an instruction, and a transaction holds about this many. */
const PER_TX = 2;

/**
 * Which of an account's positions need settling now, from Hyperliquid's prices: one past liquidation, its stop or a take profit (worked out with the same rules the
 * program uses, src/lib/perps/paper.ts), or whose funding was last counted over an hour ago. Pure.
 */
export function dueMarkets(view: PaperAccountView, markets: Map<string, PerpMarket>, now: number): string[] {
  const acc = demoPerpsAccount(view, []);
  const due: string[] = [];
  for (const p of acc.positions) {
    const m = markets.get(p.market);
    if (!m) continue;
    const one = { ...acc, positions: [p] };
    const triggered = settle(one, markets, now).events.length > 0;
    if (triggered || now - p.fundingAt >= FUNDING_EVERY_S) due.push(p.market);
  }
  return due;
}

/** Every demo account with a position open, read from the program. */
async function openAccounts(rpcUrl: string): Promise<PaperAccountView[]> {
  const rpc = createSolanaRpc(rpcUrl);
  const tag = getBase58Decoder().decode(DEMO_ACCOUNT_DISCRIMINATOR);
  const found = await rpc.getProgramAccounts(programAddress, { encoding: "base64", commitment: "confirmed", filters: [{ memcmp: { offset: 0n, bytes: tag as never, encoding: "base58" } }] }).send();
  const decode = getDemoAccountDecoder();
  const out: PaperAccountView[] = [];
  for (const { pubkey, account } of found as unknown as { pubkey: string; account: { data: [string, string] } }[]) {
    try {
      const d = decode.decode(getBase64Encoder().encode(account.data[0]));
      if (d.positions.length === 0) continue;
      out.push({ address: pubkey, balance: d.balance, perpBalance: d.perpsFunded ? d.perpBalance : 10_000_000_000n, tradeCount: d.tradeCount, keeperCount: d.keeperCount, resetCount: d.resetCount, holdings: [], perps: d.positions.map((p) => perpFromChain({ ...p, market: marketName(new Uint8Array(p.market)) })), trader: d.trader } as PaperAccountView & { trader: string });
    } catch {
      /* an account that doesn't decode is skipped */
    }
  }
  return out;
}

/**
 * The keeper: settles every demo position that is due (see `dueMarkets`), so stops, take profits and liquidations happen with the app closed, and funding is counted. Each
 * settle carries prices the server signed for that account's next keeper number; the relayer pays the fee. Stops after `budgetMs`. A settle that lands after another
 * already moved the number on fails on the chain and changes nothing, so a run that overlaps another is harmless.
 */
export async function settleDemoPerps(budgetMs: number): Promise<{ accounts: number; settles: number; failed: number }> {
  const signer = priceSigner();
  const payer = await relayer();
  if (!signer || !payer) return { accounts: 0, settles: 0, failed: 0 };
  const started = Date.now();
  const url = solanaEndpoint("devnet");
  const [accounts, markets] = await Promise.all([openAccounts(url), getVenueMarkets().then((v) => v.all)]);
  const rpc = createSolanaRpc(url);
  const [config] = await findConfigPda({ programAddress });
  const now = Math.floor(Date.now() / 1000);
  let settles = 0;
  let failed = 0;
  for (const view of accounts as (PaperAccountView & { trader: string })[]) {
    if (Date.now() - started > budgetMs) break;
    const due = dueMarkets(view, markets, now).slice(0, PER_TX);
    if (!due.length) continue;
    const instructions: Instruction[] = [];
    due.forEach((name, i) => {
      const p = view.perps.find((x) => x.market === name)!;
      const signed = signPerpPrice({ market: markets.get(name)!, action: "settle", closingSide: p.side === "long" ? "sell" : "buy", trader: view.trader, number: view.keeperCount + BigInt(i), signer, ttl: 60 });
      if (!signed) return;
      const price = { market: name, action: "settle" as const, fillPx: BigInt(signed.fillPx), markPx: BigInt(signed.markPx), oraclePx: BigInt(signed.oraclePx), fundingHourly: BigInt(signed.fundingHourly), maxLeverage: signed.maxLeverage, szDecimals: signed.szDecimals, feePpm: signed.feePpm, expiresAt: signed.expiresAt, signer: signed.signer, signature: Buffer.from(signed.signature, "base64"), message: Buffer.from(signed.message, "base64") };
      instructions.push(ed25519Instruction(price), getKeeperSettlePerpInstruction({ payer, demoAccount: address(view.address), config, instructions: INSTRUCTIONS_SYSVAR, quote: perpQuoteArgs(price) }, { programAddress }));
    });
    if (!instructions.length) continue;
    try {
      const { value: latest } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
      const tx = await signTransactionMessageWithSigners(pipe(createTransactionMessage({ version: 0 }), (m) => setTransactionMessageFeePayerSigner(payer, m), (m) => setTransactionMessageLifetimeUsingBlockhash(latest, m), (m) => appendTransactionMessageInstructions(instructions, m)));
      await rpc.sendTransaction(getBase64EncodedWireTransaction(tx), { encoding: "base64", preflightCommitment: "confirmed" }).send();
      settles += instructions.length / 2;
    } catch (e) {
      failed++;
      console.error("demo keeper settle failed:", e instanceof Error ? e.message : "unknown error");
    }
  }
  return { accounts: accounts.length, settles, failed };
}

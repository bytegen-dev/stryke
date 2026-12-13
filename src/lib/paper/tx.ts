import { address, appendTransactionMessageInstructions, compileTransaction, createNoopSigner, createSolanaRpc, createTransactionMessage, getBase64Encoder, getBase64EncodedWireTransaction, pipe, setTransactionMessageFeePayer, setTransactionMessageLifetimeUsingBlockhash, type Address, type Instruction } from "@solana/kit";
import { getUserBuyInstructionAsync } from "./generated/instructions/userBuy";
import { getUserClosePerpInstructionAsync } from "./generated/instructions/userClosePerp";
import { getUserBuyPredictInstructionAsync } from "./generated/instructions/userBuyPredict";
import { getUserInitPredictAccountInstructionAsync } from "./generated/instructions/userInitPredictAccount";
import { getUserResetPredictAccountInstructionAsync } from "./generated/instructions/userResetPredictAccount";
import { getUserSellPredictInstructionAsync } from "./generated/instructions/userSellPredict";
import { findPredictAccountPda } from "./generated/pdas/predictAccount";
import { getUserInitDemoAccountInstructionAsync } from "./generated/instructions/userInitDemoAccount";
import { getUserOpenPerpInstructionAsync } from "./generated/instructions/userOpenPerp";
import { getUserResetDemoAccountInstructionAsync } from "./generated/instructions/userResetDemoAccount";
import { getUserSellInstructionAsync } from "./generated/instructions/userSell";
import { getUserSetPerpExitsInstructionAsync } from "./generated/instructions/userSetPerpExits";
import { tradeMemo } from "../chain/memo.ts";
import { marketBytes } from "./book.ts";
import { ed25519Instruction } from "./ed25519.ts";
import type { PaperSide } from "./message.ts";
import { PAPER_PROGRAM_ID, PAPER_RPC, PRICE_SCALE, USD_UNIT } from "./program.ts";
import type { SignedPerpPrice, SignedPredictPrice, SignedPrice } from "./signedPrice.ts";

/** The network the demo account is on, as a wallet names it. */
export const PAPER_CHAIN = "solana:devnet";
const programAddress = address(PAPER_PROGRAM_ID);

export async function compile(feePayer: Address, instructions: Instruction[]): Promise<Uint8Array> {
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

const initIx = (trader: string) => getUserInitDemoAccountInstructionAsync({ trader: signerFor(trader) }, { programAddress });
/** The instructions to open the account first, when `init` (a first order opens the account in the same transaction). */
const opening = async (trader: string, init?: boolean): Promise<Instruction[]> => (init ? [await initIx(trader)] : []);

/** Opens the wallet's demo account. */
export async function buildInitAccountTx(trader: string): Promise<Uint8Array> {
  return compile(address(trader), [await initIx(trader)]);
}

/** Whether the wallet has opened its prediction account. */
async function hasPredictAccount(trader: string): Promise<boolean> {
  const [pda] = await findPredictAccountPda({ trader: address(trader) }, { programAddress });
  const { value } = await createSolanaRpc(PAPER_RPC).getAccountInfo(pda, { encoding: "base64", commitment: "confirmed" }).send();
  return value !== null;
}

/** Starts the demo account over: nothing held or open, and $10,000 again in each balance, predictions included. */
export async function buildResetTx(trader: string): Promise<Uint8Array> {
  const reset = [await getUserResetDemoAccountInstructionAsync({ trader: signerFor(trader) }, { programAddress })] as Instruction[];
  if (await hasPredictAccount(trader)) reset.push(await getUserResetPredictAccountInstructionAsync({ trader: signerFor(trader) }, { programAddress }));
  return compile(address(trader), reset);
}

/** A prediction buy or sell at a signed price. `shares` has 6 decimals. `init` opens the prediction account first. */
export async function buildPredictTx(o: { trader: string; action: PaperSide; side: "yes" | "no"; shares: bigint; price: SignedPredictPrice; init?: boolean }): Promise<Uint8Array> {
  const quote = { market: BigInt(o.price.market), side: o.side === "yes" ? 0 : 1, price: BigInt(o.price.price), expiresAt: BigInt(o.price.expiresAt) };
  const input = { trader: signerFor(o.trader), shares: o.shares, quote };
  const order = o.action === "buy" ? await getUserBuyPredictInstructionAsync(input, { programAddress }) : await getUserSellPredictInstructionAsync(input, { programAddress });
  const open = o.init ? [await getUserInitPredictAccountInstructionAsync({ trader: signerFor(o.trader) }, { programAddress })] : [];
  const memo = tradeMemo({ kind: "predict", action: o.action, side: o.side, market: o.price.market, shares: Number(o.shares) / 1_000_000, price: Number(o.price.price) / 1_000_000 });
  return compile(address(o.trader), [...open, ed25519Instruction(o.price), order, memo]);
}

/** A spot buy or sell at a signed price: the server's signature, then the trade. `amount` is in the token's smallest unit. `init` opens the account first. */
export async function buildTradeTx(o: { trader: string; side: PaperSide; amount: bigint; price: SignedPrice; init?: boolean }): Promise<Uint8Array> {
  const quote = { token: address(o.price.key), decimals: o.price.decimals, price: o.price.price, expiresAt: BigInt(o.price.expiresAt) };
  const input = { trader: signerFor(o.trader), amount: o.amount, quote };
  const trade = o.side === "buy" ? await getUserBuyInstructionAsync(input, { programAddress }) : await getUserSellInstructionAsync(input, { programAddress });
  return compile(address(o.trader), [...(await opening(o.trader, o.init)), ed25519Instruction(o.price), trade, tradeMemo({ kind: "spot", action: o.side, token: o.price.key, amount: String(o.amount) })]);
}

/** A perp price as the instruction takes it. */
export const perpQuoteArgs = (p: SignedPerpPrice) => ({ market: marketBytes(p.market), fillPx: p.fillPx, markPx: p.markPx, oraclePx: p.oraclePx, fundingHourly: p.fundingHourly, maxLeverage: p.maxLeverage, szDecimals: p.szDecimals, feePpm: p.feePpm, expiresAt: BigInt(p.expiresAt) });

const pxUnits = (px: number) => BigInt(Math.round(px * PRICE_SCALE));
const trimArgs = (trims: { px: number; fraction: number }[] | null | undefined) => (trims ?? []).map((t) => ({ px: pxUnits(t.px), fractionBps: Math.round(t.fraction * 10_000) }));

/** Opens (or adds to) a perp position at a signed price, with `margin` dollars at `leverage`, and its stop and take profits. */
export async function buildOpenPerpTx(o: { trader: string; side: "long" | "short"; margin: number; leverage: number; stopPx?: number | null; trims?: { px: number; fraction: number }[] | null; price: SignedPerpPrice; init?: boolean }): Promise<Uint8Array> {
  const ix = await getUserOpenPerpInstructionAsync(
    { trader: signerFor(o.trader), side: o.side === "long" ? 0 : 1, margin: BigInt(Math.floor(o.margin * USD_UNIT)), leverage: o.leverage, stopPx: o.stopPx ? pxUnits(o.stopPx) : 0n, trims: trimArgs(o.trims), quote: perpQuoteArgs(o.price) },
    { programAddress },
  );
  return compile(address(o.trader), [...(await opening(o.trader, o.init)), ed25519Instruction(o.price), ix, tradeMemo({ kind: "perp", action: "open", market: o.price.market, side: o.side, marginUsd: o.margin, leverage: o.leverage })]);
}

/** Closes `fraction` (1 is all) of the position on the price's market. */
export async function buildClosePerpTx(o: { trader: string; fraction: number; price: SignedPerpPrice }): Promise<Uint8Array> {
  const ix = await getUserClosePerpInstructionAsync({ trader: signerFor(o.trader), fractionBps: Math.max(1, Math.min(10_000, Math.round(o.fraction * 10_000))), quote: perpQuoteArgs(o.price) }, { programAddress });
  return compile(address(o.trader), [ed25519Instruction(o.price), ix, tradeMemo({ kind: "perp", action: "close", market: o.price.market, fraction: o.fraction })]);
}

/** Changes a position's stop (null removes it) and take profits. No price is needed. */
export async function buildSetExitsTx(o: { trader: string; market: string; stopPx: number | null; trims: { px: number; fraction: number }[] }): Promise<Uint8Array> {
  const ix = await getUserSetPerpExitsInstructionAsync({ trader: signerFor(o.trader), market: marketBytes(o.market), stopPx: o.stopPx ? pxUnits(o.stopPx) : 0n, trims: trimArgs(o.trims) }, { programAddress });
  return compile(address(o.trader), [ix]);
}

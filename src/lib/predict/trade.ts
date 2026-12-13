import { address, createNoopSigner, type Address, type Instruction } from "@solana/kit";
import { findAssociatedTokenPda, getCreateAssociatedTokenIdempotentInstruction, TOKEN_PROGRAM_ADDRESS } from "@solana-program/token";
import { tradeMemo } from "../chain/memo.ts";
import { compile } from "../paper/tx.ts";
import { getMintPairInstruction } from "./generated/instructions/mintPair";
import { getRedeemPairInstruction } from "./generated/instructions/redeemPair";
import { getSwapYesNoInstruction } from "./generated/instructions/swapYesNo";
import { YesNoDirection } from "./generated/types/yesNoDirection";
import type { PredictMarket } from "./markets.ts";
import { PUSD_UNIT } from "./program.ts";

/** How much worse than the quote a trade may fill before the program refuses it: the quote is computed here, the program rounds its own way and others trade too. */
const SLIPPAGE = 0.99;

type OnChain = NonNullable<PredictMarket["chain"]>;

const units = (dollars: number) => BigInt(Math.floor(dollars * PUSD_UNIT));
const ata = async (owner: string, mint: string) => (await findAssociatedTokenPda({ owner: address(owner), mint: address(mint), tokenProgram: TOKEN_PROGRAM_ADDRESS }))[0];

async function accounts(trader: string, c: OnChain) {
  const signer = createNoopSigner(address(trader));
  const [userCollateral, userYes, userNo] = await Promise.all([ata(trader, c.collateral), ata(trader, c.yesMint), ata(trader, c.noMint)]);
  const base = { signer, market: address(c.address), yesMint: address(c.yesMint), noMint: address(c.noMint), userYes, userNo };
  const pool = { poolYes: address(c.poolYes), poolNo: address(c.poolNo) };
  const makeAccounts: Instruction[] = [
    getCreateAssociatedTokenIdempotentInstruction({ payer: signer, ata: userYes, owner: address(trader), mint: address(c.yesMint) }),
    getCreateAssociatedTokenIdempotentInstruction({ payer: signer, ata: userNo, owner: address(trader), mint: address(c.noMint) }),
  ];
  return { base, pool, userCollateral, makeAccounts };
}

/**
 * Buying a side: the buyer puts `spend` pUSD in for a pair of tokens (one YES and one NO for each dollar), then gives the pool the tokens of the other side for more of the
 * side they want. `shares` is what the quote says they end with in all.
 */
export async function buildBuyTx(o: { trader: string; market: PredictMarket; side: "yes" | "no"; spend: number; shares: number }): Promise<Uint8Array> {
  const c = o.market.chain;
  if (!c) throw new Error("This market is practice only.");
  const { base, pool, userCollateral, makeAccounts } = await accounts(o.trader, c);
  const amount = units(o.spend);
  const out = units((o.shares - o.spend) * SLIPPAGE);
  return compile(address(o.trader), [
    ...makeAccounts,
    getMintPairInstruction({ ...base, collateralMint: address(c.collateral), vault: address(c.vault), userCollateral, amount }),
    getSwapYesNoInstruction({ ...base, ...pool, direction: o.side === "yes" ? YesNoDirection.NoToYes : YesNoDirection.YesToNo, amountIn: amount, minOutput: out }),
    tradeMemo({ kind: "predict", action: "buy", side: o.side, market: o.market.id, usd: o.spend }),
  ]);
}

/**
 * Selling a side: the seller gives the pool some of their tokens for tokens of the other side, until they hold as many of each as they can pair up, then turns the pairs
 * back into pUSD. `give` is how many of their tokens go to the pool, and `proceeds` the pUSD the quote says they end with.
 */
export async function buildSellTx(o: { trader: string; market: PredictMarket; side: "yes" | "no"; give: number; proceeds: number }): Promise<Uint8Array> {
  const c = o.market.chain;
  if (!c) throw new Error("This market is practice only.");
  const { base, pool, userCollateral, makeAccounts } = await accounts(o.trader, c);
  const redeem = units(o.proceeds * SLIPPAGE);
  return compile(address(o.trader), [
    ...makeAccounts,
    getSwapYesNoInstruction({ ...base, ...pool, direction: o.side === "yes" ? YesNoDirection.YesToNo : YesNoDirection.NoToYes, amountIn: units(o.give), minOutput: redeem }),
    getRedeemPairInstruction({ ...base, collateralMint: address(c.collateral), vault: address(c.vault), userCollateral, amount: redeem }),
    tradeMemo({ kind: "predict", action: "sell", side: o.side, market: o.market.id, shares: o.give }),
  ]);
}

export type { Address };

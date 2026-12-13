import { address, createSolanaRpc } from "@solana/kit";
import { fetchMaybePredictAccount } from "../paper/generated/accounts/predictAccount";
import { findPredictAccountPda } from "../paper/generated/pdas/predictAccount";
import { PAPER_PROGRAM_ID, PAPER_RPC, STARTING_USD, USD_UNIT } from "../paper/program.ts";
import { SHARE_UNIT } from "./price.ts";

/** What a wallet's prediction account on devnet holds, in dollars and whole shares. */
export interface PredictAccountView {
  /** False until the first order opens it; the balance is then the starting one. */
  opened: boolean;
  balance: number;
  tradeCount: number;
  stakes: { marketId: string; side: "yes" | "no"; shares: number; cost: number }[];
}

export async function readPredictAccount(owner: string): Promise<PredictAccountView> {
  const programAddress = address(PAPER_PROGRAM_ID);
  const [pda] = await findPredictAccountPda({ trader: address(owner) }, { programAddress });
  const account = await fetchMaybePredictAccount(createSolanaRpc(PAPER_RPC), pda, { commitment: "confirmed" });
  if (!account.exists) return { opened: false, balance: STARTING_USD, tradeCount: 0, stakes: [] };
  const { balance, tradeCount, stakes } = account.data;
  return {
    opened: true,
    balance: Number(balance) / USD_UNIT,
    tradeCount: Number(tradeCount),
    stakes: stakes.map((s) => ({ marketId: s.market.toString(), side: s.side === 0 ? ("yes" as const) : ("no" as const), shares: Number(s.shares) / SHARE_UNIT, cost: Number(s.cost) / USD_UNIT })),
  };
}

import { address, createSolanaRpc } from "@solana/kit";
import { fetchMaybePaperAccount } from "./generated/accounts/paperAccount";
import { findPaperAccountPda } from "./generated/pdas/paperAccount";
import type { PaperAccountView } from "./positions.ts";
import { PAPER_PROGRAM_ID } from "./program.ts";

/** The app's devnet RPC (signed-in, limited to a few reads). Paper trading runs on devnet only. */
export const PAPER_RPC = "/api/paper/rpc";
const programAddress = address(PAPER_PROGRAM_ID);

/** A wallet's paper account, or null when it has not opened one. */
export async function readPaperAccount(trader: string, rpcUrl: string = PAPER_RPC): Promise<PaperAccountView | null> {
  const rpc = createSolanaRpc(rpcUrl);
  const [pda] = await findPaperAccountPda({ trader: address(trader) }, { programAddress });
  const account = await fetchMaybePaperAccount(rpc, pda, { commitment: "confirmed" });
  if (!account.exists) return null;
  const d = account.data;
  return {
    address: pda,
    balanceLamports: d.balanceLamports,
    tradeCount: d.tradeCount,
    resetCount: d.resetCount,
    lots: d.lots.map((l) => ({ mint: l.mint, tokenAmount: l.tokenAmount, costLamports: l.costLamports, openedAt: Number(l.openedAt), decimals: l.decimals })),
  };
}

/** A wallet's real devnet SOL, in SOL: it pays the network fee for each paper trade. */
export async function devnetSol(owner: string): Promise<number> {
  const rpc = createSolanaRpc(PAPER_RPC);
  const { value } = await rpc.getBalance(address(owner), { commitment: "confirmed" }).send();
  return Number(value) / 1e9;
}

/** Waits (up to `seconds`) for the account to change from `before`: the transaction was sent, but is not on the chain at the moment the wallet answers. Returns the account as it is then. */
export async function waitForChange(trader: string, changed: (a: PaperAccountView | null) => boolean, seconds = 30): Promise<PaperAccountView | null> {
  const until = Date.now() + seconds * 1000;
  let latest: PaperAccountView | null = null;
  while (Date.now() < until) {
    try {
      latest = await readPaperAccount(trader);
      if (changed(latest)) return latest;
    } catch {
      /* a read that fails is tried again */
    }
    await new Promise((r) => setTimeout(r, 1200));
  }
  return latest;
}

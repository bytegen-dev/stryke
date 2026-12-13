import { address, createSolanaRpc } from "@solana/kit";
import { ed25519Instruction } from "../paper/ed25519.ts";
import { fetchMaybePredictAccount } from "../paper/generated/accounts/predictAccount";
import { getKeeperSettlePredictInstructionAsync } from "../paper/generated/instructions/keeperSettlePredict";
import { findPredictAccountPda } from "../paper/generated/pdas/predictAccount";
import { buildResultMessage, OUTCOME_BYTE } from "../paper/message.ts";
import { PAPER_PROGRAM_ID, QUOTE_TTL_SECONDS } from "../paper/program.ts";
import { relayer, sendAsRelayer } from "../paper/relayer.ts";
import { priceSigner } from "../paper/signer.ts";
import { polymarketById } from "./polymarket.ts";
import { rpcEndpoint } from "./solanaRpcProxy.ts";

const programAddress = address(PAPER_PROGRAM_ID);

/**
 * Pays out what a wallet holds in questions Polymarket has resolved: for each, the server signs the result and sends it, paying the fee. The server does not decide
 * anything: it passes on Polymarket's result.
 */
export async function settlePredictFor(trader: string): Promise<{ settled: number; failed: number }> {
  const signer = priceSigner();
  const payer = await relayer();
  if (!signer || !payer) return { settled: 0, failed: 0 };
  const rpc = createSolanaRpc(rpcEndpoint("devnet"));
  const [pda] = await findPredictAccountPda({ trader: address(trader) }, { programAddress });
  const account = await fetchMaybePredictAccount(rpc, pda, { commitment: "confirmed" });
  if (!account.exists) return { settled: 0, failed: 0 };
  let settled = 0;
  let failed = 0;
  for (const market of new Set(account.data.stakes.map((s) => s.market))) {
    try {
      const outcome = (await polymarketById(market.toString()))?.market.winner;
      if (!outcome) continue;
      const expiresAt = BigInt(Math.floor(Date.now() / 1000) + QUOTE_TTL_SECONDS);
      const message = buildResultMessage({ programId: PAPER_PROGRAM_ID, trader, market, outcome, expiresAt });
      const approval = ed25519Instruction({ signer: signer.address, signature: signer.sign(message), message });
      const settle = await getKeeperSettlePredictInstructionAsync({ predictAccount: pda, market, outcome: OUTCOME_BYTE[outcome], expiresAt }, { programAddress });
      await sendAsRelayer(payer, [approval, settle], "The result couldn't be recorded.", "The result is taking too long to record.");
      settled++;
    } catch (e) {
      failed++;
      console.error("predict settle failed:", e instanceof Error ? e.message : "unknown error");
    }
  }
  return { settled, failed };
}

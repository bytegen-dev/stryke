import { isAddressFor } from "../chain/chains.ts";
import { readPaperAccount } from "../paper/account.ts";
import { paperPositions } from "../paper/positions.ts";
import { LAMPORTS_PER_SOL } from "../paper/program.ts";
import type { PaperSnapshot } from "../agent/tools.ts";
import { rpcEndpoint } from "./solanaRpcProxy.ts";

/**
 * The paper accounts of the wallets given (the account's own wallet and the Solana wallets it watches: a paper account belongs to the wallet that signs for it), read from the test
 * network now. A wallet with no paper account, or one that cannot be read, is left out.
 */
export async function paperSnapshots(wallets: string[]): Promise<PaperSnapshot[]> {
  const unique = [...new Set(wallets.filter((w) => isAddressFor("solana", w)))].slice(0, 5);
  const url = rpcEndpoint("devnet");
  const read = await Promise.all(unique.map((wallet) => readPaperAccount(wallet, url).then((account) => ({ wallet, account }), () => ({ wallet, account: null }))));
  return read.flatMap(({ wallet, account }) =>
    account
      ? [
          {
            wallet,
            balanceSol: Number(account.balanceLamports) / LAMPORTS_PER_SOL,
            trades: Number(account.tradeCount),
            positions: paperPositions(account.lots, () => null).map((p) => ({ mint: p.mint, tokens: p.tokens, costSol: p.cost, openedAt: p.openedAt })),
          },
        ]
      : [],
  );
}

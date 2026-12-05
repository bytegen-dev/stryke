import { isAddressFor } from "../chain/chains.ts";
import { readPaperAccount } from "../paper/account.ts";
import { paperPositions } from "../paper/positions.ts";
import { usd } from "../paper/program.ts";
import type { PaperSnapshot } from "../agent/tools.ts";
import { rpcEndpoint } from "./solanaRpcProxy.ts";

/**
 * The demo accounts of the wallets given (the wallet the person trades demo with, the account's own wallet and the Solana wallets it watches: a demo account belongs to the
 * wallet that signs for it), read from the test network now. A wallet with no demo account, or one that cannot be read, is left out.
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
            balanceUsd: usd(account.balance),
            perpsBalanceUsd: usd(account.perpBalance),
            trades: Number(account.tradeCount),
            positions: paperPositions(account.holdings, () => null).map((p, i) => ({ mint: p.mint, chain: account.holdings[i].chain, tokens: p.tokens, costUsd: p.cost, openedAt: p.openedAt })),
            perpsOpen: account.perps.length,
          },
        ]
      : [],
  );
}

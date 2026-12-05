import { address, createSolanaRpc, getAddressEncoder, getProgramDerivedAddress, getUtf8Encoder, type Address } from "@solana/kit";
import { fromTokenKey, marketName } from "./book.ts";
import { fetchMaybeDemoAccount } from "./generated/accounts/demoAccount";
import { perpFromChain, type PaperAccountView } from "./positions.ts";
import { PAPER_PROGRAM_ID, PAPER_RPC } from "./program.ts";

export { PAPER_RPC };
const programAddress = address(PAPER_PROGRAM_ID);

/** The seed of a wallet's demo account, after which comes the wallet (anchor/programs/paper-trading/src/constants.rs). */
export const DEMO_SEED = "demo";

/** Where a wallet's demo account is. */
export async function paperAccountAddress(trader: string): Promise<Address> {
  const [pda] = await getProgramDerivedAddress({ programAddress, seeds: [getUtf8Encoder().encode(DEMO_SEED), getAddressEncoder().encode(address(trader))] });
  return pda;
}

/** A wallet's demo account, or null when it has not opened one. Each holding's key is read back as its chain and address. */
export async function readPaperAccount(trader: string, rpcUrl: string = PAPER_RPC): Promise<PaperAccountView | null> {
  const rpc = createSolanaRpc(rpcUrl);
  const pda = await paperAccountAddress(trader);
  const account = await fetchMaybeDemoAccount(rpc, pda, { commitment: "confirmed" });
  if (!account.exists) return null;
  const d = account.data;
  return {
    address: pda,
    balance: d.balance,
    // An account from before perps had a balance of their own reads as $10,000 for perps: the program starts it at that on its first perps trade.
    perpBalance: d.perpsFunded ? d.perpBalance : 10_000_000_000n,
    tradeCount: d.tradeCount,
    keeperCount: d.keeperCount,
    resetCount: d.resetCount,
    holdings: d.holdings.map((h) => {
      const t = fromTokenKey(h.token);
      return { mint: t.address, chain: t.chain, amount: h.amount, cost: h.cost, openedAt: Number(h.openedAt), decimals: h.decimals };
    }),
    perps: d.positions.map((p) => perpFromChain({ ...p, market: marketName(new Uint8Array(p.market)) })),
  };
}

/** A wallet's real devnet SOL, in SOL: it pays the network fee for each order. */
export async function devnetSol(owner: string): Promise<number> {
  const rpc = createSolanaRpc(PAPER_RPC);
  const { value } = await rpc.getBalance(address(owner), { commitment: "confirmed" }).send();
  return Number(value) / 1e9;
}

/** Waits (up to `seconds`) for the account to change: the transaction was sent, but is not on the chain at the moment the wallet answers. Returns the account as it is then. */
export async function waitForChange(trader: string, changed: (a: PaperAccountView | null) => boolean, seconds = 30): Promise<PaperAccountView | null> {
  const until = Date.now() + seconds * 1000;
  let latest: PaperAccountView | null = null;
  while (Date.now() < until) {
    try {
      latest = await readPaperAccount(trader, PAPER_RPC);
      if (changed(latest)) return latest;
    } catch {
      /* a read that fails is tried again */
    }
    await new Promise((r) => setTimeout(r, 1200));
  }
  return latest;
}

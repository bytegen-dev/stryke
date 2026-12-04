import { address, createSolanaRpc, getAddressEncoder, getProgramDerivedAddress, getUtf8Encoder, type Address } from "@solana/kit";
import { BOOK_SEED, fromTokenKey, type PaperBook } from "./book.ts";
import { fetchMaybePaperAccount } from "./generated/accounts/paperAccount";
import type { PaperAccountView, PaperLot } from "./positions.ts";
import { PAPER_PROGRAM_ID } from "./program.ts";

/** The app's devnet RPC (signed-in, limited to a few reads). Paper trading runs on devnet only. */
export const PAPER_RPC = "/api/paper/rpc";
const programAddress = address(PAPER_PROGRAM_ID);

/** Where a wallet's paper account of `book` is: the book's seed, then the wallet. */
export async function paperAccountAddress(trader: string, book: PaperBook = "sol"): Promise<Address> {
  const [pda] = await getProgramDerivedAddress({ programAddress, seeds: [getUtf8Encoder().encode(BOOK_SEED[book]), getAddressEncoder().encode(address(trader))] });
  return pda;
}

/**
 * A wallet's paper account of `book` (paper SOL unless said), or null when it has not opened one. A pUSD lot's token key is read back as its chain and address; one
 * that isn't a key this app makes is left out.
 */
export async function readPaperAccount(trader: string, rpcUrl: string = PAPER_RPC, book: PaperBook = "sol"): Promise<PaperAccountView | null> {
  const rpc = createSolanaRpc(rpcUrl);
  const pda = await paperAccountAddress(trader, book);
  const account = await fetchMaybePaperAccount(rpc, pda, { commitment: "confirmed" });
  if (!account.exists) return null;
  const d = account.data;
  const lots: PaperLot[] = d.lots.flatMap((l): PaperLot[] => {
    const base = { tokenAmount: l.tokenAmount, costLamports: l.costLamports, openedAt: Number(l.openedAt), decimals: l.decimals };
    if (book === "sol") return [{ ...base, mint: l.mint }];
    const t = fromTokenKey(l.mint);
    return t ? [{ ...base, mint: t.address, chain: t.chain }] : [];
  });
  return { book, address: pda, balanceLamports: d.balanceLamports, tradeCount: d.tradeCount, resetCount: d.resetCount, lots };
}

/** A wallet's real devnet SOL, in SOL: it pays the network fee for each paper trade. */
export async function devnetSol(owner: string): Promise<number> {
  const rpc = createSolanaRpc(PAPER_RPC);
  const { value } = await rpc.getBalance(address(owner), { commitment: "confirmed" }).send();
  return Number(value) / 1e9;
}

/** Waits (up to `seconds`) for the account to change from `before`: the transaction was sent, but is not on the chain at the moment the wallet answers. Returns the account as it is then. */
export async function waitForChange(trader: string, changed: (a: PaperAccountView | null) => boolean, seconds = 30, book: PaperBook = "sol"): Promise<PaperAccountView | null> {
  const until = Date.now() + seconds * 1000;
  let latest: PaperAccountView | null = null;
  while (Date.now() < until) {
    try {
      latest = await readPaperAccount(trader, PAPER_RPC, book);
      if (changed(latest)) return latest;
    } catch {
      /* a read that fails is tried again */
    }
    await new Promise((r) => setTimeout(r, 1200));
  }
  return latest;
}

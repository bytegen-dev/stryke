import type { AgentAction } from "@/lib/agent/tools.ts";
import type { WalletSigner } from "@/lib/wallet/standard.ts";
import type { PublicWatch } from "@/lib/watch/public.ts";
import { shortMint } from "@/lib/format.ts";
import { buildTransferBatchTx } from "@/lib/wallet/transfer.ts";
import { buildSwapTx } from "@/lib/wallet/swap.ts";

/**
 * The imported wallet an action moves funds from, which must be the one connected to sign. A read-only watch is never a signing source.
 */
function sourceFor(watchId: string, signer: WalletSigner, watches: PublicWatch[]): string {
  const watched = watches.find((w) => w.id === watchId);
  if (!watched) throw new Error("That source wallet is no longer on your watchlist.");
  if (!watched.imported) throw new Error("This wallet is watch-only. Import it from its wallet menu before using it for transfers or trades.");
  if (watched.wallet !== signer.address) throw new Error(`Connect the wallet you're sending from (${shortMint(watched.wallet)}) to confirm this.`);
  return watched.wallet;
}

/**
 * Runs a confirmed CoTrader action in the browser. Account-management actions (rules, watches) go through the app's API. Transfers and trades build a Solana
 * transaction and hand it to the connected wallet to sign and send. Throws a plain error with a message the page can show when something cannot be done.
 */
export async function executeAgentAction(action: AgentAction, signer: WalletSigner | null, watches: PublicWatch[]): Promise<void> {
  switch (action.kind) {
    case "set_rules": {
      const res = await fetch("/api/watch/rules", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: action.watchId, rules: action.rules }) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Could not save the rules.");
      break;
    }
    case "add_watch": {
      const res = await fetch("/api/watch", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ wallet: action.wallet, chain: action.chain }) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Could not add the wallet.");
      break;
    }
    case "remove_watch": {
      const res = await fetch("/api/watch/remove", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ id: action.watchId }) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Could not remove the wallet.");
      break;
    }
    case "transfer": {
      if (!signer) throw new Error("Connect a wallet that can sign transactions to send funds.");
      const watched = watches.find((w) => w.id === action.watchId);
      if (watched && watched.chain !== "solana") throw new Error("Transfers are currently available from Solana wallets only.");
      const from = sourceFor(action.watchId, signer, watches);
      const tx = await buildTransferBatchTx({ from, recipients: action.recipients, mint: action.mint, decimals: action.decimals });
      await signer.signAndSendTransaction(tx);
      break;
    }
    case "trade": {
      if (!signer) throw new Error("Connect a wallet that can sign transactions to trade.");
      const watched = watches.find((w) => w.id === action.watchId);
      if (watched && watched.chain !== "solana") throw new Error("Trades are currently available from Solana wallets only.");
      const from = sourceFor(action.watchId, signer, watches);
      const tx = await buildSwapTx({ from, side: action.side, mint: action.mint, amount: action.amount, decimals: action.decimals });
      await signer.signAndSendTransaction(tx);
      break;
    }
  }
}

import type { AgentAction } from "@/lib/agent/tools.ts";
import type { WalletSigner } from "@/lib/wallet/standard.ts";
import type { PublicWatch } from "@/lib/watch/public.ts";
import { shortMint } from "@/lib/format.ts";
import { buildTransferTx } from "@/lib/wallet/transfer.ts";
import { buildSwapTx } from "@/lib/wallet/swap.ts";

/**
 * The wallet an action moves funds from: the watched wallet it names, which must be the one connected to sign (only it can pay and sign). Throws a clear
 * message when the connected wallet is a different one.
 */
function sourceFor(watchId: string, signer: WalletSigner, watches: PublicWatch[]): string {
  const watched = watches.find((w) => w.id === watchId)?.wallet;
  if (watched && watched !== signer.address) throw new Error(`Connect the wallet you're sending from (${shortMint(watched)}) to confirm this.`);
  return signer.address;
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
      const from = sourceFor(action.watchId, signer, watches);
      const tx = await buildTransferTx({ from, to: action.to, amount: action.amount, mint: action.mint, decimals: action.decimals });
      await signer.signAndSendTransaction(tx);
      break;
    }
    case "trade": {
      if (!signer) throw new Error("Connect a wallet that can sign transactions to trade.");
      const from = sourceFor(action.watchId, signer, watches);
      const tx = await buildSwapTx({ from, side: action.side, mint: action.mint, amount: action.amount, decimals: action.decimals });
      await signer.signAndSendTransaction(tx);
      break;
    }
  }
}

import { findAssociatedTokenPda, TOKEN_PROGRAM_ADDRESS } from "@solana-program/token";
import { address } from "@solana/kit";
import { MIN_ORDER_USD } from "../predict/live.ts";
import { holdingsOf, liveDeps, signAndSend, USDC, WalletError, type AgentWalletDeps } from "./agentWallet.ts";
import { buildBuyOrder, buildPositionTx, listPositions, liveTradingOn } from "./jupiterOrder.ts";
import { liveEvents } from "./jupiterPredict.ts";

/**
 * A CoTrader's prediction trades on Jupiter, from its own wallet, in USDC. A buy is under the same order cap, day's limit and stop switch as its other trades. Jupiter builds
 * the transaction, so it is run against the network first and not signed unless it takes no more of the wallet's USDC than was asked.
 */

export interface PredictAsk {
  action: "list" | "buy" | "close" | "claim";
  marketId?: string;
  side?: "yes" | "no";
  usd?: number;
  positionId?: string;
}

/** What Jupiter is reached through, so tests can stand in for it. */
export const predict = {
  enabled: liveTradingOn,
  title: async (marketId: string) => {
    for (const e of (await liveEvents()) ?? []) {
      const m = (e.all ?? e.markets).find((x) => x.id === marketId);
      if (m) return `${e.title} ${m.title}`.trim();
    }
    return null;
  },
  positions: listPositions,
  buy: buildBuyOrder,
  settle: buildPositionTx,
};

/** Refuses a transaction that would fail, or that would take more than `most` USDC out of the wallet. */
export async function spendsAtMost(tx: string, owner: string, most: number, deps: AgentWalletDeps): Promise<void> {
  const [ata] = await findAssociatedTokenPda({ owner: address(owner), mint: address(USDC), tokenProgram: TOKEN_PROGRAM_ADDRESS });
  const before = (await holdingsOf(owner, deps)).usdc;
  const sim = await deps.rpc<{ value: { err: unknown; accounts?: ({ data: [string, string] } | null)[] } }>("simulateTransaction", [tx, { encoding: "base64", sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed", accounts: { encoding: "base64", addresses: [String(ata)] } }]);
  if (sim.value.err) throw new WalletError("The order would not go through, so it was not signed.");
  const data = sim.value.accounts?.[0]?.data[0];
  // A token account keeps its amount at byte 64.
  const after = data ? Number(Buffer.from(data, "base64").readBigUInt64LE(64)) / 1e6 : 0;
  if (before - after > most + 0.01) throw new WalletError("The order would take more USDC than was asked, so it was not signed.");
}

export async function predictTrade(req: PredictAsk & { accountId: string; agentId: string }, deps: AgentWalletDeps = liveDeps(), venue = predict) {
  const { stores } = deps;
  const wallet = await stores.agentWallets.get(req.accountId, req.agentId);
  if (!wallet) throw new WalletError("This CoTrader has no wallet yet.");
  if (req.action === "list") {
    const positions = await venue.positions(wallet.address);
    return positions ? { real_money: true, positions } : { error: "The positions can't be read right now." };
  }
  if (!venue.enabled()) throw new WalletError("Live prediction trading is turned off.");

  let usd = 0;
  let symbol: string;
  let tx: string;
  if (req.action === "buy") {
    if (wallet.stopped) throw new WalletError("Trading is stopped for this wallet.");
    usd = Math.round((req.usd ?? 0) * 100) / 100;
    if (!(usd >= MIN_ORDER_USD)) throw new WalletError(`The smallest order is $${MIN_ORDER_USD}.`);
    if (usd > wallet.maxOrderUsd) throw new WalletError(`That is over this wallet's limit of $${wallet.maxOrderUsd} an order.`);
    if (!req.marketId || !req.side) throw new WalletError("Say which market, and YES or NO.");
    const title = await venue.title(req.marketId);
    if (!title) throw new WalletError("That market wasn't found.");
    const have = await holdingsOf(wallet.address, deps);
    if (have.usdc + 1e-9 < usd) throw new WalletError(`The wallet holds $${have.usdc.toFixed(2)} USDC, which is not enough.`);
    const order = await venue.buy(wallet.address, req.marketId, req.side === "yes", usd);
    if (!order.ok) throw new WalletError(order.error);
    tx = order.tx;
    symbol = `${req.side.toUpperCase()} ${title}`.slice(0, 60);
  } else {
    const held = (await venue.positions(wallet.address))?.find((p) => p.id === req.positionId);
    if (!held) throw new WalletError("That position wasn't found.");
    if (req.action === "claim" && !held.claimable) throw new WalletError("There is nothing to claim on it yet.");
    const built = await venue.settle(req.action, wallet.address, held.id);
    if (!built.ok) throw new WalletError(built.error);
    tx = built.tx;
    symbol = `${held.isYes ? "YES" : "NO"} ${held.title}`.slice(0, 60);
  }
  await spendsAtMost(tx, wallet.address, usd, deps);

  const slot = await stores.agentWallets.reserve({ accountId: req.accountId, agentId: req.agentId, at: deps.now(), kind: req.action === "buy" ? "buy" : "close", mint: USDC, symbol, usd }, wallet.maxDayUsd);
  if (!slot.ok) throw new WalletError(slot.why === "day" ? `That would pass this wallet's limit of $${wallet.maxDayUsd} a day.` : "Another trade from this wallet is still being made.");
  let left = false;
  try {
    const sent = await signAndSend(wallet.walletId, tx, deps, async (signature) => {
      left = true;
      await stores.agentWallets.finish(slot.id, { signature });
    });
    await stores.agentWallets.finish(slot.id, { status: sent.confirmed ? "done" : "sent" });
    return { action: req.action, position: symbol, usd, signature: sent.signature, confirmed: sent.confirmed, note: "Jupiter fills the order in a few moments. Tell them to check their positions before asking again." };
  } catch (e) {
    await stores.agentWallets.finish(slot.id, { status: left && !(e instanceof WalletError) ? "sent" : "failed", error: e instanceof Error ? e.message.slice(0, 300) : "unknown error" });
    throw e instanceof WalletError ? e : new WalletError(left ? "The order was sent but couldn't be checked. Look at the positions before trying again." : "The order didn't go through.");
  }
}

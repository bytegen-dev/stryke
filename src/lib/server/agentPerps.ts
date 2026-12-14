import { address, type Instruction } from "@solana/kit";
import { getJupiterMarkets } from "../perps/jupiter.ts";
import { buildClose, buildOpen, isLiveMarket, unrealizedUsd } from "../perps/jupiterLive.ts";
import { holdingsOf, keepSolForFees, liveDeps, signAndSend, USDC, WalletError, type AgentWalletDeps } from "./agentWallet.ts";
import { buildAndSimulate, liveEnabled, readWallet } from "./jupiterLive.ts";

/**
 * A CoTrader's perps on Jupiter, from its own wallet, in USDC. The same limits as its spot trades: the order cap on the margin, the day's limit, the stop switch (closing is
 * still allowed, as it only takes risk off), and every order is run against the network before it is signed.
 */

export const MAX_AGENT_LEVERAGE = 10;
/** Jupiter's request and position accounts are paid for in SOL, returned when they close. */
export const MIN_PERP_SOL = 0.02;
const SLIPPAGE = 0.01;

export interface PerpAsk {
  action: "list" | "open" | "close";
  market: string;
  side: "long" | "short";
  usd?: number;
  leverage?: number;
}

/** What Jupiter is reached through, so tests can stand in for it. */
export const jupiter = {
  enabled: liveEnabled,
  price: async (market: string) => (await getJupiterMarkets().catch(() => null))?.find((m) => m.name === market)?.markPx,
  read: readWallet,
  build: buildAndSimulate,
};

export async function agentPositions(wallet: string, venue = jupiter) {
  const state = await venue.read(wallet);
  if (!state) return { error: "Jupiter can't be reached right now." };
  const positions = await Promise.all(
    state.positions.map(async (p) => {
      const px = await venue.price(p.market);
      return { market: p.market, side: p.side, size_usd: p.sizeUsd, margin_usd: p.collateralUsd, profit_usd: px ? unrealizedUsd(p, px) : null };
    }),
  );
  return { real_money: true, venue: "Jupiter", positions, orders_waiting: state.pending };
}

export async function perpTrade(req: PerpAsk & { accountId: string; agentId: string; asked: string }, deps: AgentWalletDeps = liveDeps(), venue = jupiter) {
  const { stores } = deps;
  if (!venue.enabled()) throw new WalletError("Live trading on Jupiter is turned off.");
  const wallet = await stores.agentWallets.get(req.accountId, req.agentId);
  if (!wallet) throw new WalletError("This CoTrader has no wallet yet.");
  const market = req.market;
  if (!isLiveMarket(market)) throw new WalletError("Perps from the wallet are for SOL, ETH and BTC.");
  const price = await venue.price(market);
  if (!price) throw new WalletError("Jupiter's prices can't be read right now.");
  const owner = address(wallet.address);
  const counter = BigInt(deps.now()) * 1000n + BigInt(Math.floor(Math.random() * 1000));

  let usd = 0;
  let instructions: Instruction[];
  if (req.action === "open") {
    if (wallet.stopped) throw new WalletError("Trading is stopped for this wallet.");
    usd = Math.round((req.usd ?? 0) * 100) / 100;
    const leverage = req.leverage ?? 0;
    if (!(usd >= 5)) throw new WalletError("The smallest position takes $5.");
    if (usd > wallet.maxOrderUsd) throw new WalletError(`That is over this wallet's limit of $${wallet.maxOrderUsd} an order.`);
    if (!(leverage >= 2 && leverage <= MAX_AGENT_LEVERAGE)) throw new WalletError(`Leverage from the wallet is 2x to ${MAX_AGENT_LEVERAGE}x.`);
    await keepSolForFees(wallet, MIN_PERP_SOL, deps);
    const have = await holdingsOf(wallet.address, deps);
    if (have.usdc + 1e-9 < usd) throw new WalletError(`The wallet holds $${have.usdc.toFixed(2)} USDC, which is not enough.`);
    if (have.sol < MIN_PERP_SOL) throw new WalletError(`The wallet needs at least ${MIN_PERP_SOL} SOL for Jupiter's accounts and fees.`);
    ({ instructions } = await buildOpen({ owner, market, side: req.side, marginUsd: usd, leverage, price, slippage: SLIPPAGE, counter }));
  } else {
    const state = await venue.read(wallet.address);
    const held = state?.positions.find((p) => p.market === market && p.side === req.side);
    if (!held) throw new WalletError(state ? `There is no ${market} ${req.side} open.` : "Jupiter can't be reached right now.");
    const worth = held.collateralUsd + unrealizedUsd(held, price);
    ({ instructions } = await buildClose({ owner, market, side: req.side, sizeUsd: BigInt(Math.round(held.sizeUsd * 1_000_000)), price, slippage: SLIPPAGE, counter, usdcAtLeast: Math.max(0, worth) * 0.95 }));
  }

  const built = await venue.build(wallet.address, instructions);
  if (!built) throw new WalletError("Solana couldn't be reached.");
  if (!built.simulation.ok) throw new WalletError(built.simulation.error ?? "The order would not go through, so it was not sent.");

  const slot = await stores.agentWallets.reserve({ accountId: req.accountId, agentId: req.agentId, at: deps.now(), kind: req.action === "open" ? "open" : "close", mint: USDC, symbol: `${market} ${req.side}`, usd }, wallet.maxDayUsd);
  if (!slot.ok) throw new WalletError(slot.why === "day" ? `That would pass this wallet's limit of $${wallet.maxDayUsd} a day.` : "Another trade from this wallet is still being made.");
  let left = false;
  try {
    const sent = await signAndSend(wallet.walletId, built.tx, deps, async (signature) => {
      left = true;
      await stores.agentWallets.finish(slot.id, { signature });
    });
    await stores.agentWallets.finish(slot.id, { status: sent.confirmed ? "done" : "sent" });
    return { action: req.action, market, side: req.side, margin_usd: usd, leverage: req.leverage, signature: sent.signature, confirmed: sent.confirmed, note: "The order is with Jupiter, which fills it in a few moments. Tell them to check the position before asking again." };
  } catch (e) {
    await stores.agentWallets.finish(slot.id, { status: left && !(e instanceof WalletError) ? "sent" : "failed", error: e instanceof Error ? e.message.slice(0, 300) : "unknown error" });
    if (e instanceof WalletError) throw e;
    throw Object.assign(new WalletError(left ? "The order was sent but couldn't be checked. Look at the positions before trying again." : "The order didn't go through."), { unsure: left });
  }
}

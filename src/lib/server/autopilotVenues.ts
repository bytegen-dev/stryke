import { isLiveMarket, LIVE_MARKETS, unrealizedUsd } from "../perps/jupiterLive.ts";
import type { LiveIo, LiveRead } from "../autopilot/live.ts";
import type { PerpAction } from "../perps/signed.ts";
import { jupiter, perpTrade } from "./agentPerps.ts";
import { maxStrikeOrderUsd, readStrikeState, strikeCall } from "./strike.ts";
import { getStores } from "./stores.ts";

/**
 * Jupiter and Strike, in the shape Autopilot's live engine reads Hyperliquid in. Neither keeps a stop order or a fill history here, so both are `watched`: the engine checks
 * the stop and take-profit itself.
 */

type Act = Awaited<ReturnType<LiveIo["act"]>>;
const read = (positions: { coin: string; side: "long" | "short"; size: number; unrealizedPnl: number }[], withdrawable: number): LiveRead => ({
  summary: { accountValue: withdrawable, marginUsed: 0, withdrawable, positions: positions.map((p) => ({ ...p, entryPx: 0, leverage: 0, isCross: false, liquidationPx: null, marginUsed: 0, roePct: 0, funding: 0 })) },
  orders: [],
  fills: [],
});
const why = (e: unknown) => (e instanceof Error ? e.message : "The order didn't go through.");
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Reads until the position is there (or gone), since an order fills a moment after it is taken. Gives up quietly: the next run looks again. */
async function settle(look: () => Promise<LiveRead>, market: string, there: boolean, wait: number): Promise<void> {
  for (let i = 0; i < 10; i++) {
    const r = await look().catch(() => null);
    if (r && r.summary.positions.some((p) => p.coin === market) === there) return;
    await pause(wait);
  }
}

/** Autopilot on Jupiter, from the reporting CoTrader's own wallet, inside that wallet's order and day limits. */
export function jupiterIo(accountId: string, agentId: string, address: string, save: LiveIo["save"], deps = { venue: jupiter, trade: perpTrade, wait: 2_000 }): LiveIo {
  const look = async () => {
    const state = await deps.venue.read(address);
    if (!state) throw new Error("Jupiter can't be reached right now.");
    const positions = await Promise.all(
      state.positions.map(async (p) => {
        const px = await deps.venue.price(p.market);
        if (!px) throw new Error("Jupiter's prices can't be read right now.");
        return { coin: p.market as string, side: p.side, size: p.sizeUsd, unrealizedPnl: unrealizedUsd(p, px) };
      }),
    );
    return read(positions, state.usdc);
  };
  return {
    watched: true,
    only: [...LIVE_MARKETS],
    read: look,
    save,
    act: async (a: PerpAction, held: LiveRead): Promise<Act> => {
      if (a.action !== "open" && a.action !== "close") return { ok: false, error: "Jupiter can't do that." };
      const market = a.action === "open" ? a.market : a.id;
      if (!isLiveMarket(market)) return { ok: false, error: "Jupiter trades SOL, ETH and BTC only." };
      const side = a.action === "open" ? a.side : held.summary.positions.find((p) => p.coin === market)?.side;
      if (!side) return { ok: true };
      try {
        await deps.trade({ accountId, agentId, asked: "autopilot", action: a.action, market, side, ...(a.action === "open" ? { usd: a.margin, leverage: a.leverage } : {}) });
      } catch (e) {
        return { ok: false, error: why(e), unsure: (e as { unsure?: boolean }).unsure === true };
      }
      await settle(look, market, a.action === "open", deps.wait);
      return { ok: true };
    },
  };
}

/** Autopilot on the person's Strike account, through the API wallet connected on Perps. */
export function strikeIo(accountId: string, save: LiveIo["save"], deps = { state: readStrikeState, call: strikeCall, wait: 1_000 }): LiveIo {
  let prices = new Map<string, number>();
  const look = async () => {
    const s = await deps.state(accountId, "mainnet");
    // A positions read that failed looks like an empty account: it must not be taken for one.
    if (!s.ready || !s.account || s.positionsUnread) throw new Error("Strike can't be read right now.");
    io.only = [...s.markets.keys()].map((symbol) => symbol.replace("-USD", ""));
    prices = new Map([...s.markets].map(([symbol, m]) => [symbol, m.price]));
    return read(
      s.positions.filter((p) => p.size !== 0).map((p) => ({ coin: p.symbol.replace("-USD", ""), side: p.size > 0 ? ("long" as const) : ("short" as const), size: Math.abs(p.size), unrealizedPnl: p.pnl ?? 0 })),
      s.account.available,
    );
  };
  const io: LiveIo = {
    watched: true,
    read: look,
    save,
    act: async (a: PerpAction, held: LiveRead): Promise<Act> => {
      if (a.action !== "open" && a.action !== "close") return { ok: false, error: "Strike can't do that." };
      const market = a.action === "open" ? a.market : a.id;
      const symbol = `${market}-USD`;
      const order = async (body: Record<string, unknown>) => deps.call(accountId, "POST", "/v2/order", { symbol, type: "market", ...body }, { net: "mainnet" });
      if (a.action === "close") {
        const p = held.summary.positions.find((x) => x.coin === market);
        if (!p) return { ok: true };
        // Only Autopilot's share, when the person has added to the position.
        const part = a.fraction ?? 1;
        const size = part < 1 ? Math.floor(p.size * part * 1e6) / 1e6 : p.size;
        const res = await order({ side: p.side === "long" ? "sell" : "buy", size: String(size), reduce_only: true });
        if (!res.ok) return { ok: false, error: res.error };
        if (part < 1) return { ok: true };
      } else {
        const price = prices.get(symbol);
        if (!price) return { ok: false, error: `Strike has no open ${market} market.` };
        const notional = a.margin * a.leverage;
        if (notional > maxStrikeOrderUsd()) return { ok: false, error: `An order on Strike can be at most $${maxStrikeOrderUsd()} here.` };
        const lev = await deps.call(accountId, "POST", "/v2/leverage", { symbol, leverage: a.leverage }, { net: "mainnet" });
        if (!lev.ok) return { ok: false, error: lev.error };
        const res = await order({ side: a.side === "long" ? "buy" : "sell", size: String(Math.floor((notional / price) * 1e6) / 1e6) });
        // No answer, or Strike failing: the order may still have been taken.
        if (!res.ok) return { ok: false, error: res.error, unsure: res.status >= 500 };
      }
      await settle(look, market, a.action === "open", deps.wait);
      return { ok: true };
    },
  };
  return io;
}

/** The connection for a run on Jupiter or Strike, or null when it can't trade there any more. */
export async function venueIo(accountId: string, venue: "jupiter" | "strike", agentId: string | undefined, save: LiveIo["save"]): Promise<LiveIo | null> {
  if (venue === "strike") return strikeIo(accountId, save);
  const wallet = agentId ? await getStores().agentWallets.get(accountId, agentId) : null;
  return wallet ? jupiterIo(accountId, agentId!, wallet.address, save) : null;
}

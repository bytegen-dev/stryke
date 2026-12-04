import assert from "node:assert/strict";
import { test } from "node:test";
import { chat, type Complete, type ModelTurn } from "../src/lib/agent/chat.ts";
import { DEFAULT_PROFILE } from "../src/lib/agent/profile.ts";
import { readProposals, soldCost, tradeDoneMessage } from "../src/lib/agent/paperTrade.ts";
import { cleanPerpProposal, describePerpProposal, findMarket, perpDoneMessage, perpExitsLine, type PerpProposal } from "../src/lib/agent/perpTrade.ts";
import { runTool, TOOLS, type ToolContext } from "../src/lib/agent/tools.ts";
import { byName, type PerpMarket } from "../src/lib/perps/markets.ts";
import { newAccount, viewAccount, type AccountView, type PositionView } from "../src/lib/perps/paper.ts";

const market = (over: Partial<PerpMarket> = {}): PerpMarket => ({
  name: "BTC", symbol: "BTC", dex: "", szDecimals: 5, maxLeverage: 40, markPx: 100_000, oraclePx: 100_000, midPx: 100_000, buyPx: 100_010, sellPx: 99_990,
  fundingHourly: 0.0000125, prevDayPx: 95_000, dayVolumeUsd: 2_000_000_000, openInterestUsd: 3_000_000_000, ...over,
});
const MARKETS = byName([market(), market({ name: "ETH", symbol: "ETH", maxLeverage: 25, markPx: 4_000, prevDayPx: 4_100, dayVolumeUsd: 900_000_000 }), market({ name: "xyz:BTC", symbol: "BTC", dex: "xyz", maxLeverage: 10, dayVolumeUsd: 1 })]);
const held = (over: Partial<PositionView> = {}): PositionView => ({
  id: "p1", market: "ETH", symbol: "ETH", side: "short", size: 1, sizeAtOpen: 1, entryPx: 4_100, leverage: 5, marginIn: 820, margin: 820, openFee: 1.8, funding: 0.2,
  maintenanceRate: 0.02, stopPx: 4_300, trims: [{ px: 3_800, fraction: 0.5 }], openedAt: 1_700_000_000, fundingAt: 1_700_000_000,
  markPx: 4_000, liquidationPx: 4_820, unrealizedPnl: 100, roePct: 12.2, ...over,
});
const account = (positions: PositionView[] = []): AccountView => ({ ...viewAccount(newAccount(1_700_000_000), MARKETS), positions });
const ctx = (positions: PositionView[] = [], over: Partial<ToolContext> = {}): ToolContext => ({
  watches: [], alerts: [], names: async () => ({}), perps: async () => ({ account: account(positions), markets: MARKETS }), perpMarkets: async () => MARKETS, ...over,
});

test("a ticker finds Hyperliquid's own market before another exchange's of the same name", () => {
  assert.equal(findMarket(MARKETS, "btc")?.name, "BTC");
  assert.equal(findMarket(MARKETS, "xyz:BTC")?.name, "xyz:BTC");
  assert.equal(findMarket(MARKETS, "DOGE"), null);
});

test("an open is checked against the market and what is already held", () => {
  const ok = cleanPerpProposal({ action: "open", market: "btc", side: "long", margin_usdc: "100", leverage: 5, stop_price: 95_000, take_profit_price: 110_000 }, MARKETS, []);
  assert.deepEqual(ok, { ok: true, proposal: { kind: "perp", action: "open", market: "BTC", symbol: "BTC", side: "long", margin: 100, leverage: 5, stopPx: 95_000, takePx: 110_000 } });
  const err = (input: Record<string, unknown>, positions: PositionView[] = []) => {
    const r = cleanPerpProposal({ action: "open", market: "BTC", side: "long", margin_usdc: 100, leverage: 5, ...input }, MARKETS, positions);
    return r.ok ? null : r.error;
  };
  assert.match(err({ market: "DOGE" })!, /No such market/);
  assert.match(err({ side: "up" })!, /long" or "short/);
  assert.match(err({ margin_usdc: 0 })!, /above zero/);
  assert.match(err({ margin_usdc: 20_000 })!, /at most/);
  assert.match(err({ leverage: 41 })!, /1 to 40/);
  assert.match(err({ leverage: 2.5 })!, /whole number/);
  assert.match(err({ margin_usdc: 1, leverage: 2 })!, /at least \$10/);
  assert.match(err({ stop_price: 101_000 })!, /below the current price/);
  assert.match(err({ side: "short", take_profit_price: 101_000 })!, /below the current price/);
  // A position on the market already: the same side and leverage adds to it (without exits of its own); anything else is refused.
  assert.match(err({ market: "ETH", side: "long" }, [held()])!, /closed before going long/);
  assert.match(err({ market: "ETH", side: "short", leverage: 3 }, [held()])!, /at 5x/);
  const add = cleanPerpProposal({ action: "open", market: "ETH", side: "short", margin_usdc: 50, leverage: 5, stop_price: 4_500 }, MARKETS, [held()]);
  assert.ok(add.ok && add.proposal.stopPx === null);
});

test("a close needs an open position and a share of it", () => {
  assert.deepEqual(cleanPerpProposal({ action: "close", market: "ETH" }, MARKETS, [held()]), { ok: true, proposal: { kind: "perp", action: "close", market: "ETH", symbol: "ETH", side: "short", fraction: 1 } });
  const half = cleanPerpProposal({ action: "close", market: "eth", close_percent: 50 }, MARKETS, [held()]);
  assert.ok(half.ok && half.proposal.fraction === 0.5);
  assert.equal(cleanPerpProposal({ action: "close", market: "BTC" }, MARKETS, [held()]).ok, false);
  assert.equal(cleanPerpProposal({ action: "close", market: "ETH", close_percent: 150 }, MARKETS, [held()]).ok, false);
  assert.equal(cleanPerpProposal({ action: "flip", market: "ETH" }, MARKETS, [held()]).ok, false);
});

test("perps proposals are stored beside spot ones and read back; a broken one is left out", () => {
  const open: PerpProposal = { kind: "perp", action: "open", market: "BTC", symbol: "BTC", side: "long", margin: 100, leverage: 5, stopPx: 95_000, takePx: null };
  const close: PerpProposal = { kind: "perp", action: "close", market: "ETH", symbol: "ETH", side: "short", fraction: 0.5 };
  const spot = { side: "buy", mint: "So11111111111111111111111111111111111111112", symbol: "SOL", name: "Wrapped SOL", amount: "1" };
  assert.deepEqual(readProposals(JSON.parse(JSON.stringify([open, close, spot, { kind: "perp", action: "open", market: "BTC", side: "long" }]))), [open, close, spot]);
});

test("a perps proposal reads plainly on its card and when it is done", () => {
  const open: PerpProposal = { kind: "perp", action: "open", market: "BTC", symbol: "BTC", side: "long", margin: 1500, leverage: 5, stopPx: 95_000, takePx: 110_000 };
  assert.equal(describePerpProposal(open), "Long BTC 5x with $1,500");
  assert.equal(perpExitsLine(open), "Stop $95,000 · Take profit $110,000");
  assert.equal(describePerpProposal({ ...open, action: "close", side: "short", fraction: 0.5 }), "Close half your BTC short");
  assert.equal(describePerpProposal({ ...open, action: "close", fraction: 1 }), "Close your BTC long");
  assert.match(perpDoneMessage(open), /^Done: longed BTC at 5x with \$1,500 of paper USDC/);
  assert.match(perpDoneMessage({ ...open, action: "close", fraction: 0.25 }), /closed 25% of your BTC long, in your paper perps account\. Anything else\?$/);
  // A close that is known says what it came to, and that its card is there to share.
  assert.equal(perpDoneMessage({ ...open, action: "close", fraction: 1 }, { pnl: 52.5, margin: 1500 }), "Done: closed your BTC long for +$52.5 (+3.5% on margin), in your paper perps account. Your P&L card is below, to share if you like.");
  assert.match(perpDoneMessage({ ...open, action: "close", fraction: 1 }, { pnl: -30, margin: 300 }), /for -\$30 \(-10\.0% on margin\)/);
});

test("the perps tools read the account and the markets", async () => {
  const names = TOOLS.map((t) => t.name);
  for (const n of ["get_paper_perps", "get_perp_market", "propose_paper_perp"]) assert.ok(names.includes(n), n);
  const acc = JSON.parse(await runTool("get_paper_perps", {}, ctx([held()])));
  assert.equal(acc.paper_usdc_balance, 10_000);
  assert.deepEqual(acc.open_positions[0], {
    market: "ETH", symbol: "ETH", side: "short", size: 1, entry_price: 4_100, current_price: 4_000, leverage: 5, margin_usdc: 820, liquidation_price: 4_820, unrealized_result_usdc: 100,
    return_on_margin_percent: 12.2, stop_loss: 4_300, take_profits: [{ price: 3_800, percent_of_size: 50 }], funding_paid_usdc: 0.2, opened: "2023-11-14T22:13:20.000Z",
  });
  const btc = JSON.parse(await runTool("get_perp_market", { market: "BTC" }, ctx()));
  assert.equal(btc.price, 100_000);
  assert.equal(btc.change_24h_percent, 5.26);
  assert.equal(btc.funding_percent_per_hour, 0.00125);
  assert.equal(btc.max_leverage, 40);
  const busiest = JSON.parse(await runTool("get_perp_market", {}, ctx()));
  assert.deepEqual(busiest.map((m: { market: string }) => m.market), ["BTC", "ETH", "xyz:BTC"]);
  assert.match(JSON.parse(await runTool("get_perp_market", { market: "NOPE" }, ctx())).error, /no perps market/);
  assert.match(JSON.parse(await runTool("get_paper_perps", {}, { watches: [], alerts: [], names: async () => ({}) })).error, /cannot be read/);
});

test("the chat gathers a perps suggestion, and places nothing", async () => {
  const call = (input: Record<string, unknown>): ModelTurn => ({ text: "", calls: [{ id: "a", name: "propose_paper_perp", input }] });
  const answers: ModelTurn[] = [call({ action: "open", market: "BTC", side: "long", margin_usdc: 100, leverage: 5 }), { text: "Ready for you to review.", calls: [] }];
  const complete: Complete = async () => answers.shift()!;
  // The tools have no way to place an order: the suggestion only comes back for the page to show.
  const r = await chat(complete, DEFAULT_PROFILE, [{ role: "user", content: "long btc 5x with 100" }], ctx());
  assert.deepEqual(r.proposals, [{ kind: "perp", action: "open", market: "BTC", symbol: "BTC", side: "long", margin: 100, leverage: 5, stopPx: null, takePx: null }]);
  assert.equal(r.reply, "Ready for you to review.");
});

test("a sell's cost is its oldest lots first, as the paper program sells them", () => {
  const SOL = 1_000_000_000n;
  const lots = [
    { mint: "M", tokenAmount: 300n, costLamports: 3n * SOL, openedAt: 200, decimals: 0 },
    { mint: "M", tokenAmount: 100n, costLamports: 2n * SOL, openedAt: 100, decimals: 0 },
    { mint: "X", tokenAmount: 999n, costLamports: 9n * SOL, openedAt: 50, decimals: 0 },
  ];
  // 150 tokens: the 100 bought first (2 SOL) and 50 of the later 300 (0.5 SOL).
  assert.deepEqual(soldCost(lots, "M", 150n), { costSol: 2.5, openedAt: 100 });
  assert.deepEqual(soldCost(lots, "M", 400n), { costSol: 5, openedAt: 100 });
  assert.equal(soldCost(lots, "M", 401n), null);
  assert.equal(soldCost(lots, "Q", 1n), null);
  assert.match(tradeDoneMessage({ side: "sell", symbol: "BONK", tokens: 10, sol: 1, withCard: true }), /P&L card is below/);
  assert.match(tradeDoneMessage({ side: "buy", symbol: "BONK", tokens: 10, sol: 1 }), /Anything else\?$/);
});

test("live perps: the CoTrader reads the real account and suggests a real order, which places nothing", async () => {
  // Markets that trade live carry Hyperliquid's number for them; a stock market (xyz) does not trade live.
  const LIVE = byName([market({ asset: 0 }), market({ name: "ETH", symbol: "ETH", maxLeverage: 25, markPx: 4_000, asset: 1 }), market({ name: "xyz:TSLA", symbol: "TSLA", dex: "xyz", asset: 110_001 })]);
  const liveAccount = { ...account([held({ id: "ETH", openedAt: 0 })]), accountValue: 900, marginUsed: 820, withdrawable: 80 };
  const taken: unknown[] = [];
  const live = (ready: boolean) => ctx([], { propose: (p) => (taken.push(p), true), livePerps: async () => ({ account: liveAccount, ready, markets: LIVE }) });

  const read = JSON.parse(await runTool("get_perps", {}, live(true)));
  assert.equal(read.real_money, true);
  assert.equal(read.available_usdc, 80);
  assert.equal(read.open_positions[0].opened, undefined, "an open time Hyperliquid didn't give is left out");

  assert.match(JSON.parse(await runTool("propose_perp", { action: "open", market: "BTC", side: "long", margin_usdc: 50, leverage: 2 }, live(false))).error, /Turn on trading/);
  assert.match(JSON.parse(await runTool("propose_perp", { action: "open", market: "BTC", side: "long", margin_usdc: 500, leverage: 2 }, live(true))).error, /Only 80\.00 USDC is available/);
  assert.match(JSON.parse(await runTool("propose_perp", { action: "open", market: "TSLA", side: "long", margin_usdc: 50, leverage: 2 }, live(true))).error, /paper only/);

  const ok = JSON.parse(await runTool("propose_perp", { action: "open", market: "BTC", side: "long", margin_usdc: 50, leverage: 2 }, live(true)));
  assert.equal(ok.suggested, true);
  assert.match(ok.note, /Nothing has been placed/);
  assert.deepEqual(taken, [{ kind: "perp", live: true, action: "open", market: "BTC", symbol: "BTC", side: "long", margin: 50, leverage: 2, stopPx: null, takePx: null }]);
  assert.equal(describePerpProposal(taken[0] as PerpProposal), "Long BTC 2x with $50 on Hyperliquid");
  assert.equal(perpDoneMessage(taken[0] as PerpProposal), "Done: longed BTC at 2x with $50 on Hyperliquid. Anything else?");

  // Without an EVM wallet there is no live account to read or trade.
  assert.match(JSON.parse(await runTool("get_perps", {}, ctx())).error, /no EVM wallet/);
});

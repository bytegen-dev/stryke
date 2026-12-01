import assert from "node:assert/strict";
import { test } from "node:test";
import { inNative } from "../src/lib/chain/native.ts";
import { parseTrades, type HeliusTx } from "../src/lib/chain/trades.ts";
import { SOL_MINT, type PriceSeries } from "../src/lib/prices/prices.ts";
import { checkWallet, type CheckDeps } from "../src/lib/watch/check.ts";
import { EMPTY_MEMORY } from "../src/lib/watch/store.ts";
import type { Watch } from "../src/lib/watch/types.ts";

const W = "Wallet1111111111111111111111111111111111111";
const COIN = "CoinMint11111111111111111111111111111111111";
const OTHER = "OtherMint1111111111111111111111111111111111";
const SPAM = "SpamMint11111111111111111111111111111111111";
const NOW = 1_795_300_000; // a Saturday afternoon in November 2026, UTC
const HOUR = 3600;

/** A transaction in which the wallet's token balances change by `moves` (whole tokens, 6 decimals) and its SOL by `lamports`. */
const tx = (signature: string, time: number, moves: Record<string, number>, lamports = 0): HeliusTx => ({
  signature,
  timestamp: time,
  feePayer: "Other",
  fee: 5000,
  accountData: [{ account: W, nativeBalanceChange: lamports, tokenBalanceChanges: Object.entries(moves).map(([mint, n]) => ({ userAccount: W, mint, rawTokenAmount: { tokenAmount: String(Math.round(n * 1e6)), decimals: 6 } })) }],
});

/** A chain whose transactions can grow between checks, and which answers "newest first, back to `untilSignature`" the way the real history does. */
function chain(initial: HeliusTx[]) {
  const txs = [...initial]; // newest first
  const asked: (string | undefined)[] = [];
  const history: CheckDeps["history"] = async (wallet, o) => {
    asked.push(o.untilSignature);
    const i = o.untilSignature ? txs.findIndex((t) => t.signature === o.untilSignature) : -1;
    const out = i >= 0 ? txs.slice(0, i) : [...txs];
    return { ...parseTrades(wallet, out), newestSig: out[0]?.signature ?? null, count: out.length };
  };
  return { history, asked, add: (t: HeliusTx) => txs.unshift(t) };
}

/** Prices: SOL is 100 dollars, and a coin is whatever the table says (a coin not in it has no price). The newest candle is a few minutes old. */
function market(table: Record<string, number>) {
  const calls: string[] = [];
  const prices: CheckDeps["prices"] = async (mint) => {
    calls.push(mint);
    const usd = mint === SOL_MINT ? 100 : table[mint];
    return usd === undefined ? null : ({ source: "test", candles: [{ t: NOW - 600, h: usd, l: usd, c: usd }] } as PriceSeries);
  };
  return { prices, table, calls };
}

const newWatch = (rules = {}): Watch => ({ id: "w1", accountId: "a1", chain: "solana", wallet: W, name: "", unit: "SOL", rules, state: null, memory: structuredClone(EMPTY_MEMORY), view: [], resultToday: 0, utcOffsetMinutes: 0, createdAt: NOW });
const deps = (c: ReturnType<typeof chain>, m: ReturnType<typeof market>, now = NOW): CheckDeps => ({ history: c.history, prices: m.prices, now: () => now });

/** Applies an outcome to a watch the way the caller would. */
const apply = (w: Watch, o: Awaited<ReturnType<typeof checkWallet>>): Watch => ({ ...w, state: o.state, memory: o.memory, view: o.view, resultToday: o.resultToday });

// A buy of 1000 tokens for 2 SOL, a day and a bit ago. At 0.002 SOL a token that is worth exactly 2 SOL: the price in dollars is 0.2 at 100 dollars a SOL.
const BUY = tx("buy1", NOW - 30 * HOUR, { [COIN]: 1000 }, -2e9);

test("the first check is silent: it learns what is held, with cost and value, and sends no alerts", async () => {
  const c = chain([BUY]);
  const m = market({ [COIN]: 0.1 }); // worth 1 SOL: down 50%, past a 30% stop
  const out = await checkWallet(newWatch({ stopAlertPct: 30 }), deps(c, m));
  assert.equal(out.baseline, true);
  assert.deepEqual(out.alerts, []);
  assert.equal(out.view.length, 1);
  assert.equal(out.view[0].mint, COIN);
  assert.ok(Math.abs(out.view[0].cost - 2) < 0.01);
  assert.ok(Math.abs(out.view[0].value! - 1) < 1e-9);
  assert.ok(Math.abs(out.view[0].gainPct! + 50) < 0.5);
  // What the rules would have said is remembered, so it is not said later either.
  assert.ok(out.memory.positions[COIN].fired.includes(`${COIN}:stop`));
  assert.equal(out.state.newestSig, "buy1");
});

test("a later check reads only what is new, and a new trade is announced as a position being watched", async () => {
  const c = chain([BUY]);
  const m = market({ [COIN]: 0.2, [OTHER]: 0.5 });
  let w = newWatch({});
  w = apply(w, await checkWallet(w, deps(c, m)));
  assert.deepEqual(c.asked, [undefined]);
  c.add(tx("buy2", NOW - 2 * HOUR, { [OTHER]: 100 }, -0.5e9)); // 100 tokens for 0.5 SOL
  const out = await checkWallet(w, deps(c, m));
  assert.deepEqual(c.asked, [undefined, "buy1"]); // asked only for what is newer than the last one seen
  assert.equal(out.read, 1);
  assert.equal(out.baseline, false);
  assert.deepEqual(out.alerts.map((a) => [a.kind, a.title]), [["opened", `Watching ${OTHER.slice(0, 4)}…${OTHER.slice(-4)}`]]);
  assert.equal(out.view.length, 2);
  assert.equal(out.state.newestSig, "buy2");
});

test("a rule is met when the price moves, once, and the alert's key is unique to this holding of the coin", async () => {
  const c = chain([BUY]);
  const m = market({ [COIN]: 0.2 });
  let w = newWatch({ stopAlertPct: 30, trims: [{ atGainPct: 100, sellPct: 50 }] });
  w = apply(w, await checkWallet(w, deps(c, m)));
  m.table[COIN] = 0.1; // down 50%
  let out = await checkWallet(w, deps(c, m, NOW + 60));
  assert.deepEqual(out.alerts.map((a) => a.kind), ["stop"]);
  assert.match(out.alerts[0].key, new RegExp(`^${COIN}:stop@\\d+$`));
  w = apply(w, out);
  out = await checkWallet(w, deps(c, m, NOW + 120));
  assert.deepEqual(out.alerts, []); // already said
  m.table[COIN] = 0.5; // up 150%
  out = await checkWallet(apply(w, out), deps(c, m, NOW + 180));
  assert.deepEqual(out.alerts.map((a) => a.kind), ["trim"]);
});

test("a position with no price this time is shown without a value, is not run, and is not announced again when its price returns", async () => {
  const c = chain([BUY]);
  const m = market({ [COIN]: 0.2 });
  let w = newWatch({ stopAlertPct: 30 });
  w = apply(w, await checkWallet(w, deps(c, m)));
  delete m.table[COIN];
  const out = await checkWallet(w, deps(c, m, NOW + 60));
  assert.equal(out.view[0].value, null);
  assert.equal(out.view[0].gainPct, null);
  assert.deepEqual(out.alerts, []);
  w = apply(w, out);
  m.table[COIN] = 0.2;
  const back = await checkWallet(w, deps(c, m, NOW + 120));
  assert.deepEqual(back.alerts, []); // not "Watching" again
});

test("dust and worthless airdrops are not watched", async () => {
  const c = chain([tx("air", NOW - 5 * HOUR, { [SPAM]: 1_000_000 }), tx("dust", NOW - 4 * HOUR, { [OTHER]: 10 }, -0.0015e9), BUY]);
  const m = market({ [COIN]: 0.2, [SPAM]: 0.000000001, [OTHER]: 0.0001 });
  const out = await checkWallet(newWatch({}), deps(c, m));
  assert.deepEqual(out.view.map((v) => v.mint), [COIN]);
});

test("a free airdrop that is worth something is watched, and the percentage rules leave it alone", async () => {
  const c = chain([tx("air", NOW - 5 * HOUR, { [SPAM]: 1000 })]);
  const m = market({ [SPAM]: 0.5 }); // 1000 tokens at 0.5 dollars = 500 dollars = 5 SOL
  let w = newWatch({ stopAlertPct: 30, trims: [{ atGainPct: 100, sellPct: 50 }] });
  w = apply(w, await checkWallet(w, deps(c, m)));
  assert.equal(w.view[0].free, true);
  assert.equal(w.view[0].gainPct, null);
  assert.ok(Math.abs(w.view[0].value! - 5) < 1e-9);
  m.table[SPAM] = 5;
  const out = await checkWallet(w, deps(c, m, NOW + 60));
  assert.deepEqual(out.alerts, []);
});

test("today's result counts what sells realized today, and the gain on positions opened today", async () => {
  // Bought 1000 for 2 SOL yesterday; sold 400 of them today for 1.2 SOL (cost 0.8, a gain of 0.4); bought another coin today for 1 SOL, now worth 1.5.
  const day = 24 * HOUR;
  const startOfToday = Math.floor(NOW / day) * day;
  const c = chain([tx("buyB", startOfToday + 60, { [OTHER]: 100 }, -1e9), tx("sell", startOfToday + 30, { [COIN]: -400 }, 1.2e9), tx("buyA", startOfToday - 5 * HOUR, { [COIN]: 1000 }, -2e9)]);
  const m = market({ [COIN]: 0.2, [OTHER]: 1.5 }); // OTHER: 100 tokens at 1.5 dollars = 150 dollars = 1.5 SOL
  const out = await checkWallet(newWatch({}), deps(c, m));
  assert.ok(Math.abs(out.resultToday - (0.4 + 0.5)) < 0.01, `result was ${out.resultToday}`);
});

test("a coin sold out and bought again later is a new holding with its own alerts", async () => {
  const c = chain([BUY]);
  const m = market({ [COIN]: 0.2 });
  let w = newWatch({ stopAlertPct: 30 });
  w = apply(w, await checkWallet(w, deps(c, m)));
  c.add(tx("sellout", NOW - 3 * HOUR, { [COIN]: -1000 }, 2e9));
  let out = await checkWallet(w, deps(c, m, NOW + 60));
  assert.equal(out.view.length, 0);
  assert.deepEqual(out.memory.positions, {});
  w = apply(w, out);
  c.add(tx("again", NOW - HOUR, { [COIN]: 500 }, -1e9));
  out = await checkWallet(w, deps(c, m, NOW + 120));
  assert.deepEqual(out.alerts.map((a) => a.kind), ["opened"]);
  assert.match(out.alerts[0].key, new RegExp(`^${COIN}:opened@${NOW - HOUR}$`));
});

test("a failure reading the chain stops the check and changes nothing", async () => {
  const w = newWatch({});
  await assert.rejects(checkWallet(w, { history: async () => { throw new Error("helius down"); }, prices: market({}).prices, now: () => NOW }), /helius down/);
});

test("the SOL price is asked for once for a check, and each held coin once", async () => {
  const c = chain([BUY, tx("b2", NOW - 20 * HOUR, { [OTHER]: 100 }, -0.5e9)]);
  const m = market({ [COIN]: 0.2, [OTHER]: 0.5 });
  await checkWallet(newWatch({}), deps(c, m));
  assert.equal(m.calls.filter((x) => x === SOL_MINT).length, 1);
  assert.equal(m.calls.filter((x) => x === COIN).length, 1);
  assert.equal(m.calls.filter((x) => x === OTHER).length, 1);
});

test("the wallet's own coin balance is kept with the check, and a balance that cannot be read keeps the last one", async () => {
  const c = chain([BUY]);
  const m = market({ [COIN]: 0.2 });
  let balance: number | null = 3.5;
  const withBalance = (now = NOW): CheckDeps => ({ ...deps(c, m, now), balance: async () => balance });
  let w = newWatch({});
  w = apply(w, await checkWallet(w, withBalance()));
  assert.equal(w.state?.nativeBalance, 3.5);
  balance = null; // the RPC is down this time
  const out = await checkWallet(w, withBalance(NOW + 60));
  assert.equal(out.state.nativeBalance, 3.5);
  balance = 4.25;
  assert.equal((await checkWallet(apply(w, out), withBalance(NOW + 120))).state.nativeBalance, 4.25);
  // Without a balance reader at all, nothing is claimed.
  assert.equal((await checkWallet(newWatch({}), deps(chain([BUY]), market({ [COIN]: 0.2 })))).state.nativeBalance, null);
});

test("a small real buy is watched even in a small wallet, while a free airdrop of the same worth is not", async () => {
  const SMALL = "SmallMint1111111111111111111111111111111111";
  const c = chain([tx("small", NOW - HOUR, { [SMALL]: 100 }, -0.01e9), tx("air", NOW - 2 * HOUR, { [SPAM]: 1000 })]);
  const m = market({ [SMALL]: 0.1, [SPAM]: 0.0001 }); // SMALL: 100 tokens at 0.1 dollars = 10 dollars = 0.1 SOL worth; SPAM: 1000 at 0.0001 = 0.1 dollars = 0.001 SOL
  const out = await checkWallet(newWatch({}), deps(c, m));
  assert.deepEqual(out.view.map((v) => v.mint), [SMALL]);
});

test("quotes price every position at once, and the slow candles are only asked about when the quotes fail", async () => {
  const c = chain([BUY]);
  const m = market({ [COIN]: 0.2 });
  const base = { ...deps(c, m), quotes: async (mints: string[]) => new Map(mints.map((x) => [x, { price: x === SOL_MINT ? 100 : 0.2, symbol: x === SOL_MINT ? "SOL" : "COIN" }] as [string, { price: number; symbol: string }])) };
  const first = await checkWallet(newWatch(), base, { minBought: 0.001 });
  assert.equal(first.view[0].value, 2); // 1000 tokens at 0.2 dollars, 100 dollars a SOL
  assert.deepEqual(m.calls, [], "no candle lookup when the quotes answered");

  const failing = { ...deps(chain([BUY]), market({ [COIN]: 0.2 })), quotes: async () => { throw new Error("down"); } };
  const second = await checkWallet(newWatch(), failing, { minBought: 0.001 });
  assert.equal(second.view[0].value, 2); // priced from candles instead
});

test("a token the quotes do not know has no price, and its candles are not asked for", async () => {
  const m = market({ [COIN]: 0.2 });
  const d = { ...deps(chain([BUY]), m), quotes: async (mints: string[]) => new Map(mints.filter((x) => x === SOL_MINT).map((x) => [x, { price: 100, symbol: "SOL" }] as [string, { price: number; symbol: string }])) };
  const out = await checkWallet(newWatch(), d, { minBought: 0.001 });
  assert.equal(out.view[0].value, null);
  assert.ok(!m.calls.includes(COIN));
});

// A swap paid in USDC also moves a little SOL (account rent, a tip, a refund for a closed account). That is not the price.
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
const sol = async () => 100; // SOL is 100 dollars
const none = () => ({ noTokenMove: 0, multiToken: 0, noSolLeg: 0 });

test("a buy paid in USDC costs the USDC, not the few cents of SOL that moved with it", async () => {
  const parsed = parseTrades(W, [tx("b", NOW, { [COIN]: 1000, [USDC]: -20 }, -6_000_000)]);
  assert.equal(parsed.trades.length, 1);
  assert.deepEqual([parsed.trades[0].side, parsed.trades[0].amount, parsed.trades[0].usd], ["buy", 0.006, 20]);
  const [t] = await inNative(parsed.trades, sol, none());
  assert.ok(Math.abs(t.amount - 0.2) < 1e-9, `cost ${t.amount} SOL, expected 0.2`);
  assert.equal(t.usd, undefined);
});

test("a sell paid out in USDC receives the USDC, not the SOL refunded for closing the account", async () => {
  const parsed = parseTrades(W, [tx("s", NOW, { [COIN]: -1000, [USDC]: 20 }, 2_040_000)]);
  assert.deepEqual([parsed.trades[0].side, parsed.trades[0].usd], ["sell", 20]);
  const [t] = await inNative(parsed.trades, sol, none());
  assert.ok(Math.abs(t.amount - 0.2) < 1e-9, `received ${t.amount} SOL, expected 0.2`);
});

test("a buy paid in USDC with no SOL moving, and a buy paid in SOL alone, are read as before", async () => {
  const usdOnly = parseTrades(W, [tx("u", NOW, { [COIN]: 1000, [USDC]: -20 })]);
  assert.deepEqual([usdOnly.trades[0].amount, usdOnly.trades[0].usd], [0, 20]);
  assert.ok(Math.abs((await inNative(usdOnly.trades, sol, none()))[0].amount - 0.2) < 1e-9);
  const solOnly = parseTrades(W, [tx("o", NOW, { [COIN]: 1000 }, -2e9)]);
  assert.deepEqual([solOnly.trades[0].amount, solOnly.trades[0].usd], [2, undefined]);
  assert.equal((await inNative(solOnly.trades, sol, none()))[0].amount, 2);
});

test("a payment in both SOL and USDC adds the two, and a price that cannot be found leaves the trade out", async () => {
  const both = parseTrades(W, [tx("m", NOW, { [COIN]: 1000, [USDC]: -20 }, -5e8)]); // half a SOL (50 dollars) and 20 dollars
  const [t] = await inNative(both.trades, sol, none());
  assert.ok(Math.abs(t.amount - 0.7) < 1e-9, `cost ${t.amount} SOL, expected 0.7`);
  const dropped = none();
  assert.deepEqual(await inNative(both.trades, async () => null, dropped), []);
  assert.equal(dropped.noSolLeg, 1);
});

// Deposits: SOL or a stablecoin that comes in with nothing bought.

test("SOL that arrives is a deposit alert, once, and not on the first read", async () => {
  const c = chain([BUY]);
  const m = market({ [COIN]: 0.2 });
  const first = await checkWallet(newWatch(), deps(c, m));
  assert.equal(first.alerts.some((a) => a.kind === "deposit"), false, "the first read says nothing about the past");
  const w1 = apply(newWatch(), first);
  c.add(tx("dep1", NOW - HOUR, {}, 1.5e9));
  const second = await checkWallet(w1, deps(c, m));
  const deposits = second.alerts.filter((a) => a.kind === "deposit");
  assert.equal(deposits.length, 1);
  assert.equal(deposits[0].key, "deposit:dep1");
  assert.match(deposits[0].body, /1\.50 SOL/);
  // Reading again finds nothing new, so nothing more is said.
  const third = await checkWallet(apply(w1, second), deps(c, m));
  assert.equal(third.alerts.some((a) => a.kind === "deposit"), false);
});

test("a stablecoin that arrives is a deposit, in dollars", async () => {
  const c = chain([BUY]);
  const m = market({ [COIN]: 0.2 });
  const w1 = apply(newWatch(), await checkWallet(newWatch(), deps(c, m)));
  c.add(tx("dep2", NOW - HOUR, { [USDC]: 25 }, 0));
  const out = await checkWallet(w1, deps(c, m));
  const deposit = out.alerts.find((a) => a.kind === "deposit");
  assert.ok(deposit);
  assert.match(deposit.body, /\$25\.00 USDC/);
});

test("dust and rent coming back are not deposits", async () => {
  const c = chain([BUY]);
  const m = market({ [COIN]: 0.2 });
  const w1 = apply(newWatch(), await checkWallet(newWatch(), deps(c, m)));
  c.add(tx("rent", NOW - 2 * HOUR, {}, 2_000_000)); // 0.002 SOL
  c.add(tx("dust", NOW - HOUR, { [USDC]: 0.5 }, 0)); // 50 cents
  const out = await checkWallet(w1, deps(c, m));
  assert.equal(out.alerts.some((a) => a.kind === "deposit"), false);
});

test("a deposit alert can be switched off, and a swap is not a deposit", async () => {
  const c = chain([BUY]);
  const m = market({ [COIN]: 0.2 });
  const off = apply(newWatch({ depositAlerts: false }), await checkWallet(newWatch({ depositAlerts: false }), deps(c, m)));
  c.add(tx("dep3", NOW - HOUR, {}, 2e9));
  assert.equal((await checkWallet(off, deps(c, m))).alerts.some((a) => a.kind === "deposit"), false);

  const on = apply(newWatch(), await checkWallet(newWatch(), deps(c, m)));
  c.add(tx("swap1", NOW - 600, { [OTHER]: 500 }, -1e9)); // bought a token with 1 SOL
  assert.equal((await checkWallet(on, deps(c, m))).alerts.some((a) => a.kind === "deposit"), false);
});

import assert from "node:assert/strict";
import test from "node:test";
import type { PaperProposal } from "../src/lib/agent/paperTrade.ts";
import { proposalKey } from "../src/lib/agent/paperTrade.ts";
import { coinRefOf, createGecko, type Fetch } from "../src/lib/journal/coingecko.ts";
import { entriesFromProposals } from "../src/lib/journal/entry.ts";
import { recall, traceOf } from "../src/lib/journal/recall.ts";
import { lessonsOf, memoryCompare } from "../src/lib/journal/lessons.ts";
import { dueHorizons, goneStale, returnPct, scoreFor } from "../src/lib/journal/score.ts";
import { settleDue, settleEntry } from "../src/lib/journal/settle.ts";
import { createMemoryJournalStore } from "../src/lib/journal/store.ts";
import type { JournalEntry } from "../src/lib/journal/types.ts";

const H = 3_600_000;
const T0 = 1_800_000_000_000;

const entry = (over: Partial<JournalEntry> = {}): JournalEntry => ({ id: "e1", accountId: "A", agentId: "g", kind: "perp", subject: "BTC", chain: null, symbol: "BTC", direction: 1, action: "open", summary: "Open long BTC", sizeUsd: 100, leverage: null, reason: "r", status: "taken", key: "k", informed: false, looked: [], entryPrice: 100, scores: [], createdAt: T0, ...over });

test("a decision's result follows its direction, and leverage multiplies it but a loss stops at the stake", () => {
  assert.equal(returnPct(1, null, 100, 110), 10);
  assert.equal(returnPct(-1, null, 100, 110), -10);
  assert.equal(returnPct(1, 5, 100, 110), 50);
  assert.equal(returnPct(1, 20, 100, 90), -100);
  assert.equal(returnPct(0, null, 100, 110), null);
  assert.equal(returnPct(1, null, null, 110), null);
});

test("proposals become entries: trades are kept, a change to copy trading is not, and a close points against its position", () => {
  const spot: PaperProposal = { side: "buy", mint: "So11111111111111111111111111111111111111112", symbol: "SOL", name: "Solana", amount: "200" };
  const list = entriesFromProposals(
    [spot, { kind: "perp", action: "close", market: "BTC", symbol: "BTC", side: "long", fraction: 1 }, { kind: "strike", net: "testnet", action: "open", symbol: "ETH-USD", side: "short", sizeUsd: 300, leverage: 5 }, { kind: "predict", market: "m1", question: "Will it rain?", side: "yes", amount: 10 }, { kind: "copy", change: { action: "stop" } as never, summary: "x" }],
    { accountId: "a", agentId: "g", reply: "  because\n\n it looks strong  ", now: T0 },
  );
  assert.deepEqual(list.map((e) => [e.kind, e.subject, e.direction]), [["spot", spot.mint, 1], ["perp", "BTC", -1], ["strike", "ETH", -1], ["predict", "m1", 0]]);
  assert.equal(list[0].reason, "because it looks strong");
  assert.equal(list[0].key, proposalKey(spot));
  assert.equal(list[2].leverage, 5);
});

test("scores come due by horizon, and a suggestion nobody answered goes stale", () => {
  const e = entry();
  assert.deepEqual(dueHorizons(e, T0 + 30 * 60_000), []);
  assert.deepEqual(dueHorizons(e, T0 + 2 * H), [3_600]);
  assert.deepEqual(dueHorizons(entry({ scores: [scoreFor(e, 100, 3_600, 101, T0)] }), T0 + 25 * H), [86_400]);
  assert.deepEqual(dueHorizons(entry({ direction: 0 }), T0 + 800 * H), []);
  assert.equal(goneStale(entry({ status: "pending" }), T0 + 2 * H), true);
  assert.equal(goneStale(entry({ status: "taken" }), T0 + 2 * H), false);
});

test("recall counts only what was known at that moment, so asking about the past never sees the future", () => {
  const e = entry({ scores: [scoreFor(entry(), 100, 3_600, 105, T0 + H), scoreFor(entry(), 100, 86_400, 80, T0 + 24 * H)] });
  const before = recall([e], { market: "btc" }, T0 + 2 * H);
  assert.equal(before.scored, 1);
  assert.deepEqual(before.taken, { wins: 1, losses: 0, avgReturnPct: 5 });
  const after = recall([e], { market: "btc" }, T0 + 30 * H);
  assert.deepEqual(after.taken, { wins: 0, losses: 1, avgReturnPct: -20 });
  assert.equal(recall([e], { market: "btc" }, T0 - H).matched, 0);
});

test("recall keeps passed suggestions apart: it says whether passing was right", () => {
  const scored = (status: JournalEntry["status"], later: number, id: string) => entry({ id, status, scores: [scoreFor(entry(), 100, 3_600, later, T0 + H)] });
  const r = recall([scored("taken", 110, "1"), scored("declined", 110, "2"), scored("skipped", 90, "3"), entry({ id: "4", symbol: "ETH", subject: "ETH" })], { market: "BTC" }, T0 + 5 * H);
  assert.equal(r.matched, 3);
  assert.deepEqual(r.taken, { wins: 1, losses: 0, avgReturnPct: 10 });
  assert.deepEqual(r.notTaken, { wouldHaveWon: 1, wouldHaveLost: 1 });
  assert.equal(recall([scored("taken", 110, "1")], { market: "BTC", direction: -1 }, T0 + 5 * H).matched, 0);
});

test("the journal store keeps accounts apart and an answer finds the newest pending entry with its key", async () => {
  const store = createMemoryJournalStore();
  const base = { agentId: "g", kind: "spot" as const, subject: "m", chain: "solana", symbol: "X", direction: 1 as const, action: "buy" as const, summary: "s", sizeUsd: 1, leverage: null, reason: "", key: "same", informed: false, looked: [] };
  await store.add([{ ...base, accountId: "A", createdAt: T0 }, { ...base, accountId: "A", createdAt: T0 + 1 }, { ...base, accountId: "B", createdAt: T0 }]);
  assert.equal(await store.answer("A", "g", "same", "taken"), true);
  const mine = await store.list("A");
  assert.deepEqual(mine.map((e) => e.status), ["taken", "pending"]);
  assert.equal((await store.list("B"))[0].status, "pending");
  assert.equal(await store.answer("A", "g", "other", "taken"), false);
  assert.equal(await store.answer("A", "other-agent", "same", "taken"), false);
});

const priceTable = (points: Record<number, number>): Fetch => async (url) => {
  const from = Number(new URL(url).searchParams.get("from"));
  const to = Number(new URL(url).searchParams.get("to"));
  const mid = (from + to) / 2;
  const key = Object.keys(points).map(Number).find((t) => Math.abs(t - mid) < 60);
  return { ok: true, status: 200, json: async () => ({ prices: key === undefined ? [] : [[key * 1000, points[key]]] }) };
};

test("settling gives a stale suggestion its skipped mark, finds the entry price and scores each horizon that has come", async () => {
  const store = createMemoryJournalStore();
  await store.add([{ accountId: "A", agentId: "g", kind: "perp", subject: "BTC", chain: null, symbol: "BTC", direction: 1, action: "open", summary: "Open long BTC", sizeUsd: 100, leverage: 2, reason: "", key: "k", informed: false, looked: [], createdAt: T0 }]);
  const t = T0 / 1000;
  const gecko = createGecko({ key: "k", fetchImpl: priceTable({ [t]: 100, [t + 3_600]: 110, [t + 86_400]: 90 }) });
  const now = T0 + 25 * H;
  assert.equal(await settleDue(store, gecko, 5_000, now), 1);
  const [e] = await store.list("A");
  assert.equal(e.status, "skipped");
  assert.equal(e.entryPrice, 100);
  assert.deepEqual(e.scores.map((s) => [s.horizon, s.price, s.returnPct]), [[3_600, 110, 20], [86_400, 90, -20]]);
  // The week has not come yet, so there is nothing due until it has.
  assert.equal((await store.due(now, 10)).length, 0);
  assert.equal((await store.due(T0 + 8 * 86_400_000, 10)).length, 1);
});

test("a price that is not there yet is waited for, then recorded as missing after two days", async () => {
  const store = createMemoryJournalStore();
  const gecko = createGecko({ key: "k", fetchImpl: priceTable({}) });
  const e = entry({ id: "x", status: "taken", entryPrice: 100 });
  await store.add([{ ...e }]);
  await store.answer("A", "g", "k", "taken");
  const [kept] = await store.list("A");
  await store.update(kept.id, { entryPrice: 100 });
  kept.entryPrice = 100;
  assert.equal(await settleEntry(kept, store, gecko, T0 + 2 * H), null);
  const late = await settleEntry(kept, store, gecko, T0 + 4 * 86_400_000);
  assert.deepEqual(late?.scores?.map((s) => [s.horizon, s.price, s.returnPct]), [[3_600, null, null], [86_400, null, null]]);
});

test("a market with no coin behind it is finished at once, and nothing is scored without a key", async () => {
  const store = createMemoryJournalStore();
  const stock = entry({ subject: "xyz:TSLA", symbol: "TSLA", entryPrice: null });
  await store.add([{ ...stock }]);
  const [kept] = await store.list("A");
  const done = await settleEntry(kept, store, createGecko({ key: "k", fetchImpl: priceTable({}) }), T0 + 2 * H);
  assert.deepEqual(done?.scores?.map((s) => s.returnPct), [null]);
  assert.equal(coinRefOf(entry({ kind: "predict", subject: "m" })), null);
  assert.equal(createGecko().configured, false);
  assert.equal(await settleEntry(entry({ id: "y" }), store, createGecko(), T0 + 2 * H), null);
});

test("a contract and a ticker are looked up the way CoinGecko names them", async () => {
  assert.deepEqual(coinRefOf(entry({ kind: "spot", subject: "MintX", chain: "bnb" })), { by: "contract", platform: "binance-smart-chain", address: "MintX" });
  assert.equal(coinRefOf(entry({ kind: "spot", subject: "0x1", chain: "elysium" })), null);
  assert.deepEqual(coinRefOf(entry({ subject: "ETH" })), { by: "id", id: "ethereum" });
  const urls: string[] = [];
  const gecko = createGecko({ key: "k", pro: true, fetchImpl: async (url, init) => { urls.push(`${url}|${JSON.stringify(init?.headers)}`); return { ok: true, status: 200, json: async () => ({ prices: [] }) }; } });
  await gecko.priceAt({ by: "contract", platform: "solana", address: "A" }, T0 / 1000);
  assert.match(urls[0], /^https:\/\/pro-api\.coingecko\.com\/api\/v3\/coins\/solana\/contract\/A\/market_chart\/range\?vs_currency=usd/);
  assert.match(urls[0], /x-cg-pro-api-key/);
});

const scoredEntry = (id: string, later: number, over: Partial<JournalEntry> = {}): JournalEntry => entry({ id, scores: [scoreFor(entry(), 100, 3_600, later, T0 + H)], ...over });

test("a market that lost most of the time becomes a rule, one that won most of the time a setup, and a few cases say nothing", () => {
  const losses = [scoredEntry("1", 90), scoredEntry("2", 95), scoredEntry("3", 98), scoredEntry("4", 110)];
  const wins = [scoredEntry("5", 110, { symbol: "ETH", subject: "ETH" }), scoredEntry("6", 120, { symbol: "ETH", subject: "ETH" }), scoredEntry("7", 105, { symbol: "ETH", subject: "ETH" })];
  const few = [scoredEntry("8", 50, { symbol: "SOL", subject: "SOL" }), scoredEntry("9", 50, { symbol: "SOL", subject: "SOL" })];
  const lessons = lessonsOf([...losses, ...wins, ...few]);
  assert.deepEqual(lessons.map((l) => [l.type, l.scope.by === "market" ? l.scope.market : "lev", l.wins, l.total]), [["rule", "BTC", 1, 4], ["setup", "ETH", 3, 3]]);
  assert.equal(lessons[0].avgReturnPct, -1.7);
  assert.equal(lessons[0].evidence.length, 4);
  // A suggestion nobody has answered yet, one that cannot be scored and one with no result are not counted.
  assert.deepEqual(lessonsOf([scoredEntry("a", 90, { status: "pending" }), scoredEntry("b", 90, { direction: 0 }), entry({ id: "c" })]), []);
});

test("an opposite direction is its own pattern, and high leverage is a lesson of its own across markets", () => {
  const mixed = [scoredEntry("1", 90, { leverage: 20, subject: "BTC" }), scoredEntry("2", 90, { leverage: 15, symbol: "ETH", subject: "ETH" }), scoredEntry("3", 95, { leverage: 10, symbol: "SOL", subject: "SOL" }), scoredEntry("4", 110, { leverage: 2, symbol: "SOL", subject: "SOL", direction: -1 })];
  const l = lessonsOf(mixed);
  assert.deepEqual(l.map((x) => x.scope.by), ["leverage"]);
  assert.equal(l[0].type, "rule");
  assert.equal(l[0].total, 3);
});

test("suggestions made with the journal's memory are compared with those made without it", () => {
  const e = [scoredEntry("1", 110, { informed: true }), scoredEntry("2", 90, { informed: true }), scoredEntry("3", 90), scoredEntry("4", 90), scoredEntry("5", 110), entry({ id: "6", informed: true })];
  assert.deepEqual(memoryCompare(e), { with: { scored: 2, wins: 1, avgReturnPct: 0 }, without: { scored: 3, wins: 1, avgReturnPct: -3.3 } });
});

test("an entry counts as informed only when the CoTrader read the journal and it had results for that market", () => {
  const perp = { kind: "perp" as const, action: "open" as const, market: "BTC", symbol: "BTC", side: "long" as const, margin: 100, leverage: 5 };
  const ctx = { accountId: "a", agentId: "g", reply: "r", now: T0 };
  assert.equal(entriesFromProposals([perp], { ...ctx, recalled: true, scoredIn: (m) => (m === "BTC" ? 2 : 0) })[0].informed, true);
  assert.equal(entriesFromProposals([perp], { ...ctx, recalled: true, scoredIn: () => 0 })[0].informed, false);
  assert.equal(entriesFromProposals([perp], { ...ctx, recalled: false, scoredIn: () => 5 })[0].informed, false);
  assert.equal(entriesFromProposals([perp], ctx)[0].informed, false);
});

test("a trace shows the earlier cases as the journal held them when the suggestion was made, and never the suggestion itself or anything after it", () => {
  const early = scoredEntry("early", 110, { createdAt: T0 - 30 * H, scores: [scoreFor(entry(), 100, 3_600, 110, T0 - 29 * H), scoreFor(entry(), 100, 86_400, 80, T0 - 6 * H + 24 * H)] });
  const later = scoredEntry("later", 90, { createdAt: T0 + H });
  const now = entry({ id: "now", createdAt: T0 });
  const trace = traceOf([early, now, later], now);
  assert.equal(trace.matched, 1);
  // Only the hour's score had been taken by then: the day's, taken after, is not shown.
  assert.deepEqual(trace.cases.map((c) => [c.returnPct, c.afterSeconds]), [[10, 3_600]]);
  assert.deepEqual(traceOf([now], now), { matched: 0, scored: 0, cases: [] });
});

test("an entry keeps what the CoTrader looked at, once each", () => {
  const perp = { kind: "perp" as const, action: "open" as const, market: "BTC", symbol: "BTC", side: "long" as const, margin: 100, leverage: 5 };
  const e = entriesFromProposals([perp], { accountId: "a", agentId: "g", reply: "r", now: T0, looked: ["get_positions", "recall_journal", "get_positions"] })[0];
  assert.deepEqual(e.looked, ["get_positions", "recall_journal"]);
});

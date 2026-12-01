import assert from "node:assert/strict";
import { test } from "node:test";
import type { PublicWatch } from "../src/lib/watch/public.ts";
import { activeCount, applyView, DEFAULT_VIEW, moveWallet, parseView, portfolioValue } from "../src/lib/watch/view.ts";

const w = (id: string, o: Partial<PublicWatch> = {}): PublicWatch => ({ id, chain: "solana", wallet: `Wallet${id}1111111111111111111111111111111111`, name: "", unit: "SOL", rules: {}, view: [], resultToday: 0, pnl: { "24h": 0, "7d": 0, "30d": 0 }, checkedAt: 100, lastActivityAt: null, nativeBalance: 0, stableBalance: null, lastError: null, ...o });
const ids = (l: PublicWatch[]) => l.map((x) => x.id).join(",");
const list = [w("a", { nativeBalance: 1, lastActivityAt: 50 }), w("b", { nativeBalance: 9, lastActivityAt: 10, name: "Degen" }), w("c", { nativeBalance: 3, lastActivityAt: 90, resultToday: 2 })];

test("sorting by added, value and recent activity", () => {
  assert.equal(ids(applyView(list, DEFAULT_VIEW)), "a,b,c");
  assert.equal(ids(applyView(list, { ...DEFAULT_VIEW, sort: "value" })), "b,c,a");
  assert.equal(ids(applyView(list, { ...DEFAULT_VIEW, sort: "activity" })), "c,a,b");
});

test("a wallet's value is its own coin plus its priced coins", () => {
  const coin = { mint: "m", tokens: 1, cost: 1, openedAt: 1, free: false, gainPct: 0 };
  assert.equal(portfolioValue(w("x", { nativeBalance: 2, view: [{ ...coin, value: 3 }, { ...coin, value: null }] })), 5);
});

test("search matches the name or the address", () => {
  assert.equal(ids(applyView(list, { ...DEFAULT_VIEW, query: "degen" })), "b");
  assert.equal(ids(applyView(list, { ...DEFAULT_VIEW, query: "walletc" })), "c");
});

test("filters all have to pass, and hidden wallets stay out unless asked for", () => {
  assert.equal(ids(applyView(list, { ...DEFAULT_VIEW, filters: ["up"] })), "c");
  assert.equal(ids(applyView(list, { ...DEFAULT_VIEW, filters: ["up", "positions"] })), "");
  assert.equal(ids(applyView(list, { ...DEFAULT_VIEW, hidden: ["a"] })), "b,c");
  assert.equal(ids(applyView(list, { ...DEFAULT_VIEW, hidden: ["a"], showHidden: true })), "a,b,c");
});

test("the Options badge counts what differs from the plain list", () => {
  assert.equal(activeCount(DEFAULT_VIEW), 0);
  assert.equal(activeCount({ ...DEFAULT_VIEW, sort: "value", filters: ["up", "down"], showHidden: true }), 4);
});

test("a saved view that is not ours is ignored", () => {
  assert.deepEqual(parseView({ sort: "nonsense", filters: ["up", "x"], hidden: ["a", 3] }), { ...DEFAULT_VIEW, filters: ["up"], hidden: ["a"] });
  assert.deepEqual(parseView(null), DEFAULT_VIEW);
});

test("the person's own order comes first, and a wallet added since goes last", () => {
  assert.equal(ids(applyView(list, { ...DEFAULT_VIEW, order: ["c", "a"] })), "c,a,b");
  assert.equal(ids(applyView(list, { ...DEFAULT_VIEW, order: ["b", "gone", "c"] })), "b,c,a");
});

test("moving a wallet puts it at the place and keeps the rest in order", () => {
  assert.deepEqual(moveWallet(["a", "b", "c"], "c", 0), ["c", "a", "b"]);
  assert.deepEqual(moveWallet(["a", "b", "c"], "a", 1), ["b", "a", "c"]);
  assert.deepEqual(moveWallet(["a", "b", "c"], "a", 9), ["b", "c", "a"]);
  assert.deepEqual(moveWallet(["a", "b"], "x", 0), ["a", "b"]);
});

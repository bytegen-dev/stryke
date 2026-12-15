import assert from "node:assert/strict";
import { test } from "node:test";
import { askPrompts, type Activity } from "../src/components/home/askPrompts.ts";

const tc = (key: string) => key;
const texts = (a: Activity | null) => askPrompts(tc, a).map((x) => x.text);

test("nothing is offered until the wallets have been read", () => {
  assert.deepEqual(texts(null), []);
});

test("someone with no coins, positions or alerts is not offered a summary of nothing", () => {
  assert.deepEqual(texts({ wallets: 0, positions: 0, alerts: 0, funded: false }), ["askWhat", "askMarket", "askDemo"]);
  assert.deepEqual(texts({ wallets: 2, positions: 0, alerts: 0, funded: false }), ["askWhat", "askMarket", "askDemo"]);
});

test("someone with something is offered only questions that have an answer", () => {
  assert.deepEqual(texts({ wallets: 1, positions: 0, alerts: 0, funded: true }), ["ask1", "askMarket"]);
  assert.deepEqual(texts({ wallets: 1, positions: 3, alerts: 0, funded: true }), ["ask1", "ask2", "askMarket"]);
  assert.deepEqual(texts({ wallets: 1, positions: 3, alerts: 2, funded: true }), ["ask1", "ask2", "ask3"]);
  assert.deepEqual(texts({ wallets: 1, positions: 0, alerts: 1, funded: false }), ["ask1", "ask3", "askMarket"]);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { HIDDEN, showMoney, type Rates } from "../src/lib/displayMoney.ts";
import { DEFAULT_SETTINGS, parseSettings, resolveTheme } from "../src/lib/settings.ts";

const rates: Rates = { solUsd: 200, perUsd: { NGN: 1500, EUR: 0.9, JPY: 150 } };

test("stored settings are read back, and anything unknown falls back to the defaults", () => {
  assert.deepEqual(parseSettings(null), DEFAULT_SETTINGS);
  assert.deepEqual(parseSettings("not json"), DEFAULT_SETTINGS);
  assert.deepEqual(parseSettings(JSON.stringify({ theme: "light", reduceMotion: true, highContrast: true, currency: "NGN", hideBalances: true })), { theme: "light", reduceMotion: true, highContrast: true, currency: "NGN", hideBalances: true });
  assert.deepEqual(parseSettings(JSON.stringify({ theme: "neon", currency: "XXX", hideBalances: "yes" })), DEFAULT_SETTINGS);
  assert.equal(parseSettings(JSON.stringify({ currency: "SOL" })).currency, "SOL");
});

test("the system theme follows the device, the others are taken as they are", () => {
  assert.equal(resolveTheme("system", true), "light");
  assert.equal(resolveTheme("system", false), "dark");
  assert.equal(resolveTheme("dark", true), "dark");
  assert.equal(resolveTheme("light", false), "light");
});

test("SOL stays SOL, and a currency is the amount times the dollar price times that currency's rate", () => {
  assert.equal(showMoney(1.5, { currency: "SOL", rates }), "1.50 SOL");
  assert.equal(showMoney(1.5, { currency: "USD", rates }), "$300.00");
  assert.equal(showMoney(1.5, { currency: "NGN", rates }), "₦450,000");
  assert.equal(showMoney(-0.5, { currency: "USD", rates }), "-$100.00");
  assert.equal(showMoney(0.0005, { currency: "USD", rates }), "$0.10");
  assert.equal(showMoney(0.00001, { currency: "USD", rates }), "$0.002");
  assert.equal(showMoney(2, { currency: "JPY", rates }), "¥60,000");
});

test("without rates, or for a currency with no rate, the amount stays in SOL rather than showing a wrong number", () => {
  assert.equal(showMoney(1.5, { currency: "NGN", rates: null }), "1.50 SOL");
  assert.equal(showMoney(1.5, { currency: "GBP", rates }), "1.50 SOL");
  assert.equal(showMoney(1.5, { currency: "USD", rates: { solUsd: 0, perUsd: {} } }), "1.50 SOL");
});

test("hiding balances shows dots whatever the currency", () => {
  assert.equal(showMoney(1.5, { currency: "USD", rates, hide: true }), HIDDEN);
  assert.equal(showMoney(1.5, { currency: "SOL", rates: null, hide: true }), HIDDEN);
});

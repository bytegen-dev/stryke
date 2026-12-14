import assert from "node:assert/strict";
import { test } from "node:test";
import { HIDDEN, NATIVE, nativeAndStable, showFigure, showMoney, walletValue, type Rates } from "../src/lib/displayMoney.ts";
import { currencyByCode, filterCurrencies, flagFor } from "../src/lib/currencies.ts";
import { ACCENTS, customAccentVars, DEFAULT_SETTINGS, HEAD_SCRIPT, STORAGE_KEY, FADE_MAX, FADE_MIN, parseSettings, resolveTheme, accentFromUrl } from "../src/lib/settings.ts";

const rates: Rates = { native: { SOL: 200 }, perUsd: { NGN: 1500, EUR: 0.9, JPY: 150, KRW: 1400 } };

test("stored settings are read back, and anything unknown falls back to the defaults", () => {
  assert.deepEqual(parseSettings(null), DEFAULT_SETTINGS);
  assert.deepEqual(parseSettings("not json"), DEFAULT_SETTINGS);
  assert.deepEqual(parseSettings(JSON.stringify({ theme: "light", accent: "mint", reduceMotion: true, highContrast: true, currency: "NGN", second: "EUR", hideBalances: true, popups: false, sound: false, volume: 25, chatButton: false, pinByDefault: true, fadePinned: true })), { theme: "light", reduceMotion: true, highContrast: true, currency: "NGN", second: "EUR", hideBalances: true, popups: false, sound: false, volume: 25, chatButton: false, pinByDefault: true, fadePinned: true, fadeOpacity: 40, accent: "mint", customAccent: "#ff8a3d", shareName: false, confirmSigning: true });
  assert.equal(parseSettings(JSON.stringify({ chatButton: false })).fadePinned, true); // on unless turned off
  assert.equal(parseSettings(JSON.stringify({ fadePinned: false })).fadePinned, false);
  assert.deepEqual([DEFAULT_SETTINGS.fadePinned, DEFAULT_SETTINGS.fadeOpacity], [true, 40]);
  assert.equal(parseSettings(JSON.stringify({ currency: NATIVE })).chatButton, true);
  assert.deepEqual(parseSettings(JSON.stringify({ theme: "neon", currency: "XXX", hideBalances: "yes" })), DEFAULT_SETTINGS);
  assert.equal(parseSettings(JSON.stringify({ currency: NATIVE })).currency, NATIVE);
  assert.equal(parseSettings(JSON.stringify({ second: "NONE" })).second, "NONE");
  assert.equal(parseSettings(JSON.stringify({ second: "XXX" })).second, DEFAULT_SETTINGS.second);
  // CoTraders are told the person's name only once they turn it on.
  assert.equal(DEFAULT_SETTINGS.shareName, false);
  assert.equal(parseSettings(JSON.stringify({ shareName: true })).shareName, true);
  assert.equal(parseSettings(JSON.stringify({ shareName: "yes" })).shareName, false);
});

test("the fade level is kept between its lowest and highest, never zero", () => {
  assert.equal(parseSettings(JSON.stringify({ fadeOpacity: 0 })).fadeOpacity, FADE_MIN);
  assert.equal(parseSettings(JSON.stringify({ fadeOpacity: -40 })).fadeOpacity, FADE_MIN);
  assert.equal(parseSettings(JSON.stringify({ fadeOpacity: 100 })).fadeOpacity, FADE_MAX);
  assert.equal(parseSettings(JSON.stringify({ fadeOpacity: 55 })).fadeOpacity, 55);
  assert.equal(parseSettings(JSON.stringify({ fadeOpacity: "low" })).fadeOpacity, DEFAULT_SETTINGS.fadeOpacity);
  assert.ok(FADE_MIN > 0);
});

test("the system theme follows the device, the others are taken as they are", () => {
  assert.equal(resolveTheme("system", true), "light");
  assert.equal(resolveTheme("system", false), "dark");
  assert.equal(resolveTheme("dark", true), "dark");
  assert.equal(resolveTheme("light", false), "light");
  // Someone who had picked the old Black theme is on Dark, which now looks as it did.
  assert.equal(parseSettings(JSON.stringify({ theme: "black" })).theme, "dark");
  assert.equal(parseSettings(JSON.stringify({ theme: "purple" })).theme, DEFAULT_SETTINGS.theme);
});

test("a wallet's own coin stays in that coin, and a currency is the amount times the coin's dollar price times that currency's rate", () => {
  assert.equal(showMoney(1.5, { unit: "SOL", currency: NATIVE, rates }), "1.50 SOL");
  assert.equal(showMoney(1.5, { unit: "SOL", currency: "USD", rates }), "$300.00");
  assert.equal(showMoney(1.5, { unit: "SOL", currency: "NGN", rates }), "₦450,000");
  assert.equal(showMoney(-0.5, { unit: "SOL", currency: "USD", rates }), "-$100.00");
  assert.equal(showMoney(0.0005, { unit: "SOL", currency: "USD", rates }), "$0.10");
  assert.equal(showMoney(0.00001, { unit: "SOL", currency: "USD", rates }), "$0.002");
  assert.equal(showMoney(2, { unit: "SOL", currency: "JPY", rates }), "¥60,000");
});

test("without rates, or for a currency with no rate, the amount stays in the coin rather than showing a wrong number", () => {
  assert.equal(showMoney(1.5, { unit: "SOL", currency: "NGN", rates: null }), "1.50 SOL");
  assert.equal(showMoney(1.5, { unit: "SOL", currency: "GBP", rates }), "1.50 SOL");
  assert.equal(showMoney(1.5, { unit: "SOL", currency: "USD", rates: { native: { SOL: 0 }, perUsd: {} } }), "1.50 SOL");
});

test("hiding balances shows dots whatever the currency", () => {
  assert.equal(showMoney(1.5, { unit: "SOL", currency: "USD", rates, hide: true }), HIDDEN);
  assert.equal(showMoney(1.5, { unit: "SOL", currency: NATIVE, rates: null, hide: true }), HIDDEN);
});

test("a currency with no minor unit is shown whole, and the others keep their cents", () => {
  assert.equal(showMoney(1, { unit: "SOL", currency: "KRW", rates }), "₩280,000");
  assert.equal(showMoney(0.0001, { unit: "SOL", currency: "KRW", rates }), "₩28");
  assert.equal(showMoney(1, { unit: "SOL", currency: "EUR", rates }), "€180.00");
});

test("currencies are found by code, name, symbol or the start of a word, and each has its flag", () => {
  assert.equal(filterCurrencies("")[0].code, NATIVE);
  assert.equal(filterCurrencies("ngn")[0].code, "NGN");
  assert.equal(filterCurrencies("naira")[0].code, "NGN");
  assert.equal(filterCurrencies("₦")[0].code, "NGN");
  assert.ok(filterCurrencies("south").some((c) => c.code === "ZAR"));
  assert.deepEqual(filterCurrencies("zzzz"), []);
  assert.equal(flagFor("NGN"), "🇳🇬");
  assert.equal(flagFor("eur"), "🇪🇺");
  assert.equal(flagFor(NATIVE), "");
  assert.equal(currencyByCode("usd")?.name, "US Dollar");
  assert.equal(currencyByCode("XXX"), undefined);
});

test("the pop-up and sound settings default to on at a moderate volume, and a volume is kept in range", () => {
  assert.deepEqual([DEFAULT_SETTINGS.popups, DEFAULT_SETTINGS.sound, DEFAULT_SETTINGS.volume], [true, true, 60]);
  assert.equal(parseSettings(JSON.stringify({ volume: 250 })).volume, 100);
  assert.equal(parseSettings(JSON.stringify({ volume: -5 })).volume, 0);
  assert.equal(parseSettings(JSON.stringify({ volume: "loud" })).volume, 60);
  assert.equal(parseSettings(JSON.stringify({ volume: 33.4 })).volume, 33);
  assert.equal(parseSettings(JSON.stringify({ popups: false })).popups, false);
  assert.equal(parseSettings(JSON.stringify({ sound: false })).sound, false);
});

test("a figure has a big line and a small one under it, unsigned, and never repeats itself", () => {
  assert.deepEqual(showFigure(1.5, { unit: "SOL", currency: "USD", second: NATIVE, rates }), { main: "$300.00", sub: "1.50 SOL" });
  assert.deepEqual(showFigure(-0.5, { unit: "SOL", currency: "USD", second: NATIVE, rates }), { main: "-$100.00", sub: "0.50 SOL" });
  assert.deepEqual(showFigure(1.5, { unit: "SOL", currency: NATIVE, second: "USD", rates }), { main: "1.50 SOL", sub: "\u2248$300.00" });
  assert.equal(showFigure(1.5, { unit: "SOL", currency: "USD", second: "USD", rates }).sub, null);
  assert.equal(showFigure(1.5, { unit: "SOL", currency: "USD", second: "NONE", rates }).sub, null);
  assert.equal(showFigure(1.5, { unit: "SOL", currency: "USD", second: NATIVE, rates, hide: true }).sub, null);
  assert.equal(showFigure(1.5, { unit: "SOL", currency: NATIVE, second: "USD", rates: null }).sub, null); // no rates yet: no line, rather than a wrong one
});

test("a wallet's balance counts its stablecoins as well as its own coin", () => {
  assert.equal(walletValue(2, 400, 200), 4); // 400 dollars at 200 dollars a SOL is 2 SOL
  assert.equal(walletValue(2, null, 200), 2);
  assert.equal(walletValue(null, 400, 200), 2);
  assert.equal(walletValue(2, 400, null), 2); // no price: the dollars cannot be counted yet
  assert.equal(walletValue(null, null, 200), null);
});

test("the small line splits out the stablecoins when there are some", () => {
  assert.equal(nativeAndStable(4, 400, 200, "SOL"), "2.00 SOL, $400.00 stablecoins"); // 400 dollars is 2 of the 4 SOL
  assert.equal(nativeAndStable(4, 0, 200, "SOL"), null);
  assert.equal(nativeAndStable(4, null, 200, "SOL"), null);
  assert.equal(nativeAndStable(4, 400, null, "SOL"), null);
});

test("the accent colour is one of the presets, mint unless chosen", () => {
  assert.equal(DEFAULT_SETTINGS.accent, "mint");
  assert.equal(ACCENTS[0].id, "mint");
  for (const a of ACCENTS) assert.equal(parseSettings(JSON.stringify({ accent: a.id })).accent, a.id);
  for (const bad of ["teal", "", 3, null, "MINT", "violet; x"]) assert.equal(parseSettings(JSON.stringify({ accent: bad })).accent, "mint");
});

test("a custom accent is read back only as a six-digit colour", () => {
  assert.equal(parseSettings(JSON.stringify({ accent: "custom", customAccent: "#AABBCC" })).customAccent, "#aabbcc");
  assert.equal(parseSettings(JSON.stringify({ accent: "custom" })).customAccent, DEFAULT_SETTINGS.customAccent);
  for (const bad of ["red", "#fff", "#gggggg", "aabbcc", "#aabbcc; x", 5]) assert.equal(parseSettings(JSON.stringify({ customAccent: bad })).customAccent, DEFAULT_SETTINGS.customAccent);
});

test("a custom accent is the colour on dark, darker on light, with text that reads on it", () => {
  const dark = customAccentVars("#ff8000", "dark");
  assert.equal(dark["--primary"], "rgb(255, 128, 0)");
  assert.equal(dark["--primary-foreground"], "#000000");
  assert.equal(customAccentVars("#ff8000", "light")["--primary"], "rgb(179, 90, 0)");
  assert.equal(customAccentVars("#101010", "dark")["--primary-foreground"], "#ffffff");
  assert.match(customAccentVars("#ff8000", "dark")["--glow-a"], /0\.035\)$/);
});

test("the script in <head> sets a custom accent before the first paint, from what is stored", () => {
  const style: Record<string, string> = {};
  const root = { dataset: {} as Record<string, string>, style: { setProperty: (k: string, v: string) => (style[k] = v) } };
  const g = globalThis as Record<string, unknown>;
  const saved = { document: g.document, window: g.window, localStorage: g.localStorage };
  g.document = { documentElement: root };
  g.window = { matchMedia: () => ({ matches: false }) };
  g.localStorage = { getItem: (k: string) => (k === STORAGE_KEY ? JSON.stringify({ theme: "dark", accent: "custom", customAccent: "#3366ff" }) : null) };
  try {
    new Function(HEAD_SCRIPT)();
  } finally {
    Object.assign(g, saved);
  }
  assert.equal(root.dataset.theme, "dark");
  assert.equal(root.dataset.accent, "custom");
  assert.equal(style["--primary"], "rgb(51, 102, 255)");
});

test("chats open pinned unless that was turned off", () => {
  assert.equal(DEFAULT_SETTINGS.pinByDefault, true);
  assert.equal(parseSettings(JSON.stringify({ chatButton: false })).pinByDefault, true);
  assert.equal(parseSettings(JSON.stringify({ pinByDefault: false })).pinByDefault, false);
});

test("an accent in the address is a preset or a hex colour, typed with or without the #", () => {
  const presets = ["mint", "violet"];
  const red = { accent: "custom", customAccent: "#ff0000" };
  assert.deepEqual(accentFromUrl("?accent=", "#ff0000", presets), { patch: red, rest: "" });
  assert.deepEqual(accentFromUrl("?accent=%23FF0000", "", presets), { patch: red, rest: "" });
  assert.deepEqual(accentFromUrl("?accent=f00&tab=2", "#rules", presets), { patch: red, rest: "?tab=2#rules" });
  assert.deepEqual(accentFromUrl("?accent=violet", "", presets), { patch: { accent: "violet" }, rest: "" });
  assert.deepEqual(accentFromUrl("?accent=nonsense", "", presets), { patch: null, rest: "" });
  assert.equal(accentFromUrl("?tab=2", "#ff0000", presets), null);
});

test("the head script saves an accent from the address and takes it out of the address", () => {
  const stored: Record<string, string> = {};
  const root = { dataset: {} as Record<string, string>, style: { setProperty: () => {} } };
  let address = "";
  const run = new Function("document", "window", "localStorage", "location", "history", HEAD_SCRIPT);
  run(
    { documentElement: root },
    { matchMedia: () => ({ matches: false }) },
    { getItem: (k: string) => stored[k] ?? null, setItem: (k: string, v: string) => void (stored[k] = v) },
    { search: "?accent=", hash: "#ff0000", pathname: "/dashboard" },
    { state: null, replaceState: (_: unknown, __: string, url: string) => void (address = url) },
  );
  assert.equal(root.dataset.accent, "custom");
  assert.equal(JSON.parse(stored[STORAGE_KEY]).customAccent, "#ff0000");
  assert.equal(address, "/dashboard");
});

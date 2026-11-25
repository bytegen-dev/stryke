import assert from "node:assert/strict";
import { test } from "node:test";
import { priceCalls } from "../src/lib/trade/price.ts";
import { callerStats, describeRule, ruleKey, ruleResults, scoreCall, type ScoredCall } from "../src/lib/trade/score.ts";
import { isSolanaAddress, mintsIn, parseTelegramExport } from "../src/lib/trade/telegram.ts";

const A = "GKaWJkSUgraALkF5GaCNpomH9ed3Vz6xnKR62WFkpump";
const B = "6uveS87KDFb7ahtR31ZZhppHuRdidoM4ujDE3x9zniM";
const C = "DfMxre4cKmvogbLrPigxmibVTTQDuzjdXojWzjCXXhzj";
const SOL = "So11111111111111111111111111111111111111112";

test("an address must decode to exactly 32 bytes, so look-alike strings are not taken for coins", () => {
  assert.ok(isSolanaAddress(A));
  assert.ok(isSolanaAddress(SOL));
  assert.equal(isSolanaAddress("hello world this is not an address at all"), false);
  assert.equal(isSolanaAddress("0OIl".repeat(9)), false); // characters outside base58
  assert.equal(isSolanaAddress("A".repeat(40)), false); // right alphabet, wrong length once decoded
  assert.equal(isSolanaAddress("z".repeat(44)), false); // decodes to more than 32 bytes
});

test("mintsIn finds each coin once, in order, and skips SOL, stablecoins and transaction signatures", () => {
  const sig = "5".repeat(88);
  const usdc = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";
  assert.deepEqual(mintsIn(`buy ${A} now! ${B} and again ${A}. paired with ${SOL} ${usdc} tx ${sig}`), [A, B]);
  assert.deepEqual(mintsIn(`https://pump.fun/coin/${A}?ref=x`), [A]);
  assert.deepEqual(mintsIn("no addresses in here, just $TICKER"), []);
  assert.deepEqual(mintsIn("the system program 11111111111111111111111111111111 is not a coin"), []);
});

const msg = (id: number, time: number, from: string, text: unknown, extra: Record<string, unknown> = {}) => ({ id, type: "message", date_unixtime: String(time), date: "2026-01-01T00:00:00", from, text, ...extra });

test("the first mention of a coin is the call, whoever repeats it later, and text can be a list of pieces or have a link", () => {
  const chat = {
    name: "Alpha",
    messages: [
      { id: 1, type: "service", date_unixtime: "100", text: "" },
      msg(2, 300, "Bob", ["look at ", { type: "code", text: A }, " 🚀"]),
      msg(3, 200, "Ann", `early on ${B}`),
      msg(4, 400, "Rick", `${A} info card`), // a later echo, not a new call
      msg(5, 500, "Cy", "see this", { text_entities: [{ type: "text_link", text: "chart", href: `https://x.test/token/${C}` }] }),
    ],
  };
  const r = parseTelegramExport(chat);
  assert.equal(r.name, "Alpha");
  assert.equal(r.messages, 4);
  assert.deepEqual(r.calls.map((c) => [c.mint, c.caller, c.time]), [[B, "Ann", 200], [A, "Bob", 300], [C, "Cy", 500]]);
  assert.equal(r.callers, 3);
});

test("a full export with several chats is read too, and the earliest mention across them wins", () => {
  const r = parseTelegramExport({ chats: { list: [{ name: "One", messages: [msg(1, 900, "Ann", A)] }, { name: "Two", messages: [msg(1, 100, "Bob", A)] }] } });
  assert.equal(r.calls.length, 1);
  assert.equal(r.calls[0].caller, "Bob");
  assert.equal(r.calls[0].chat, "Two");
});

test("a file that is not a Telegram export is refused in plain words", () => {
  assert.throws(() => parseTelegramExport({ hello: 1 }), /Telegram chat export/);
  assert.throws(() => parseTelegramExport(null), /Telegram chat export/);
});

/** Hourly candles from t=0: the price is 1 until the call at hour 2, rises, peaks, and falls back. Entry (the close before the call's candle) is 1. */
const candle = (hour: number, h: number, l: number, c: number) => ({ t: hour * 3600, h, l, c });
const path = [candle(0, 1, 1, 1), candle(1, 1, 1, 1), candle(2, 1.2, 0.95, 1.1), candle(3, 2.5, 1.1, 2), candle(4, 3, 1.9, 2.5), candle(5, 2.6, 0.4, 0.5)];

test("a call's entry is the price before its candle, its best is the highest after, and where it ended is the last close", () => {
  const o = scoreCall(path, 2 * 3600 + 600)!;
  assert.equal(o.entry, 1);
  assert.equal(o.peak, 3);
  assert.equal(o.peakAt, 4 * 3600);
  assert.equal(o.now, 0.5);
  assert.equal(o.low, 0.4);
});

test("exit rules: the target is taken when reached, a stop is taken first when a candle reaches both, and holding ends at the last close", () => {
  const o = scoreCall(path, 2 * 3600)!;
  assert.equal(o.exits[ruleKey(2, null)], 2); // reaches 2x at hour 3
  assert.equal(o.exits[ruleKey(5, null)], 0.5); // never reaches 5x, ends at the last close
  assert.equal(o.exits[ruleKey(null, null)], 0.5);
  assert.equal(o.exits[ruleKey(null, 0.5)], 0.5); // the low of 0.4 at the end hits the 50% stop
  assert.equal(o.exits[ruleKey(3, 0.7)], 3); // hour 4 reaches 3x before hour 5 falls through the stop
  // A candle that reaches both the target and the stop could have hit either first, so the stop is taken (the cautious reading).
  const both = scoreCall([candle(0, 1, 1, 1), candle(1, 3, 0.6, 2)], 3600)!;
  assert.equal(both.exits[ruleKey(2, 0.7)], 0.7);
  assert.equal(both.exits[ruleKey(2, null)], 2);
});

test("no candles, or no usable price, scores nothing", () => {
  assert.equal(scoreCall([], 100), null);
  assert.equal(scoreCall([{ t: 0, h: 0, l: 0, c: 0 }], 100), null);
});

const call = (caller: string, mint: string, peak: number | null, now = 1): ScoredCall => ({
  mint,
  caller,
  chat: "x",
  time: 0,
  outcome: peak === null ? null : { entry: 1, peak, peakAt: 7200, now, low: Math.min(1, now), exits: Object.fromEntries([1.5, 2, 3, 5, null].flatMap((tp) => [null, 0.7, 0.5].map((sl) => [ruleKey(tp, sl), tp !== null && peak >= tp ? tp : now]))) },
});

test("each caller's record counts doubles and rugs over the priced calls and says how many were priced", () => {
  const s = callerStats([call("Ann", "a", 3, 1.5), call("Ann", "b", 1.2, 0.1), call("Ann", "c", null), call("Bob", "d", 10, 5)]);
  const ann = s.find((x) => x.caller === "Ann")!;
  assert.equal(ann.calls, 3);
  assert.equal(ann.priced, 2);
  assert.equal(ann.doubled, 1);
  assert.equal(ann.rugged, 1);
  assert.equal(ann.medianPeak, 2.1);
  assert.equal(ann.medianHoursToPeak, 2);
  assert.equal(s[0].caller, "Ann"); // more priced calls first
});

test("rules are ranked by average return and holding is the baseline to beat", () => {
  const { rules, hold } = ruleResults([call("a", "1", 3, 0.2), call("a", "2", 2.5, 0.5), call("a", "3", 1.1, 1.0)]);
  assert.ok(hold);
  assert.ok(rules[0].average >= rules[rules.length - 1].average);
  assert.ok(rules[0].average > hold.average); // taking profit beats holding when the coins fall back
  assert.equal(describeRule(2, 0.7), "Sell at 2x, stop at -30%");
  assert.equal(describeRule(null, null), "Hold, never sell");
  assert.equal(ruleResults([call("a", "1", null)]).hold, null);
});

test("pricing a batch scores each coin, marks coins with no history as unpriced, and defers what time did not allow", async () => {
  const asked: string[] = [];
  const prices = async (mint: string) => (asked.push(mint), mint === A ? { source: "t", candles: path } : null);
  let calls = 0;
  const out = await priceCalls(
    [{ mint: A, time: 2 * 3600 }, { mint: B, time: 2 * 3600 }, { mint: C, time: 2 * 3600 }],
    { prices, now: () => 99999, outOfTime: () => ++calls > 2 },
  );
  assert.equal(out[A].status, "ok");
  assert.equal(out[B].status, "unpriced");
  assert.equal(out[C].status, "later");
  assert.deepEqual(asked, [A, B]);
});

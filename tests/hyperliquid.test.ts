import assert from "node:assert/strict";
import { test } from "node:test";
import { actionHash, floatToWire, limitWire, orderAction, parseClearinghouse, parseExchange, parseFills, parseOpenOrders, parsePerpPnl, roundPx, roundSize, signL1, signTyped, slippagePx, triggerWire, usdSend, withdraw } from "../src/lib/perps/hyperliquid.ts";

// The values below are hyperliquid-python-sdk's own (tests/signing_test.py): what Hyperliquid's servers check against.
const KEY = "0x0123456789012345678901234567890123456789012345678901234567890123";
const same = (a: string, b: string) => assert.equal(BigInt(a), BigInt(b));

test("an order hashes as Hyperliquid's SDK hashes it", () => {
  const action = orderAction([limitWire(4, true, 1670.1, 0.0147, false, "Ioc")]);
  assert.equal(actionHash(action, 1677777606040), "0x0fcbeda5ae3c4950a548021552a4fea2226858c4453571bf3f24ba017eac2908");
});

test("an action is signed as Hyperliquid's SDK signs it, on mainnet and testnet", async () => {
  const action = { type: "dummy", num: 100000000000 };
  const main = await signL1(KEY, action, 0, true);
  same(main.r, "0x53749d5b30552aeb2fca34b530185976545bb22d0b3ce6f62e31be961a59298");
  same(main.s, "0x755c40ba9bf05223521753995abb2f73ab3229be8ec921f350cb447e384d8ed8");
  assert.equal(main.v, 27);
  const testnet = await signL1(KEY, action, 0, false);
  same(testnet.r, "0x542af61ef1f429707e3c76c5293c80d01f74ef853e34b76efffcb57e574f9510");
  assert.equal(testnet.v, 28);
});

test("a limit order and a stop are signed as the SDK signs them", async () => {
  const order = await signL1(KEY, orderAction([limitWire(1, true, 100, 100, false, "Gtc")]), 0, true);
  same(order.r, "0xd65369825a9df5d80099e513cce430311d7d26ddf477f5b3a33d2806b100d78e");
  same(order.s, "0x2b54116ff64054968aa237c20ca9ff68000f977c93289157748a3162b6ea940e");
  assert.equal(order.v, 28);
  // The SDK's stop is not reduce-only; ours always are, so the wire is built by hand here to match it.
  const stop = { ...triggerWire(1, true, 103, 100, 100, "sl"), r: false };
  const sig = await signL1(KEY, orderAction([stop]), 0, true);
  same(sig.r, "0x98343f2b5ae8e26bb2587daad3863bc70d8792b09af1841b6fdd530a2065a3f9");
  same(sig.s, "0x6b5bb6bb0633b710aa22b721dd9dee6d083646a5f8e581a20b545be6c1feb405");
  assert.equal(sig.v, 27);
});

test("a wallet-signed action (sending USDC) matches the SDK", async () => {
  const { typedData } = usdSend("0x5e9ee1089755c3435139848e47e6635505d5a13a", "1", 1687816341423, false);
  // The SDK signs these on chain 0x66eee; the chain is part of what is signed, so it is set to match here.
  const sig = await signTyped(KEY, { ...typedData, domain: { ...typedData.domain, chainId: 0x66eee } });
  same(sig.r, "0x637b37dd731507cdd24f46532ca8ba6eec616952c56218baeff04144e4a77073");
  same(sig.s, "0x11a6a24900e6e314136d2592e2f8d502cd89b7c15b198e1bee043c9589f9fad7");
  assert.equal(sig.v, 27);
});

test("a withdrawal signs only its own fields, on Arbitrum", () => {
  const { action, typedData } = withdraw("0x5e9ee1089755c3435139848e47e6635505d5a13a", "10", 1700000000000);
  assert.equal(action.type, "withdraw3");
  assert.equal(typedData.domain.chainId, 42161);
  assert.deepEqual(Object.keys(typedData.message), ["hyperliquidChain", "destination", "amount", "time"]);
});

test("numbers go on the wire without trailing zeros, and never rounded silently", () => {
  assert.equal(floatToWire(1670.1), "1670.1");
  assert.equal(floatToWire(100), "100");
  assert.equal(floatToWire(0.0147), "0.0147");
  assert.equal(floatToWire(-0), "0");
  assert.throws(() => floatToWire(0.000000001));
});

test("prices keep 5 significant figures and the market's decimals; sizes round down", () => {
  assert.equal(roundPx(1234.567, 2), 1234.6);
  assert.equal(roundPx(0.000123456, 0), 0.000123);
  assert.equal(roundPx(105123, 5), 105123);
  assert.equal(roundSize(0.123456, 3), 0.123);
  assert.equal(slippagePx(100, true, 2), 105);
  assert.equal(slippagePx(100, false, 2), 95);
});

test("the exchange's answer: fills, errors and refusals", () => {
  assert.deepEqual(parseExchange({ status: "ok", response: { type: "order", data: { statuses: [{ filled: { totalSz: "0.02", avgPx: "1891.4", oid: 77738308 } }, { error: "Order must have minimum value of $10." }] } } }), {
    ok: true,
    statuses: [{ filled: { totalSz: 0.02, avgPx: 1891.4, oid: 77738308 } }, { error: "Order must have minimum value of $10." }],
  });
  assert.deepEqual(parseExchange({ status: "err", response: "User or API Wallet does not exist." }), { ok: false, error: "User or API Wallet does not exist." });
  assert.equal(parseExchange(null).ok, false);
});

test("an account, its orders and its fills are read from Hyperliquid's answers", () => {
  const s = parseClearinghouse({
    marginSummary: { accountValue: "1050.5", totalMarginUsed: "200" },
    withdrawable: "850.5",
    assetPositions: [
      { position: { coin: "ETH", szi: "-0.5", entryPx: "3000", leverage: { type: "isolated", value: 5 }, liquidationPx: "3500", marginUsed: "300", unrealizedPnl: "-10", returnOnEquity: "-0.0333", cumFunding: { sinceOpen: "1.2" } } },
      { position: { coin: "BTC", szi: "0" } },
    ],
  });
  assert.equal(s.withdrawable, 850.5);
  assert.equal(s.positions.length, 1);
  assert.deepEqual({ side: s.positions[0].side, size: s.positions[0].size, isCross: s.positions[0].isCross, liq: s.positions[0].liquidationPx }, { side: "short", size: 0.5, isCross: false, liq: 3500 });
  assert.deepEqual(parseClearinghouse(null), { accountValue: 0, marginUsed: 0, withdrawable: 0, positions: [] });

  const orders = parseOpenOrders([{ coin: "ETH", oid: 1, side: "B", sz: "0.0", limitPx: "3850", isTrigger: true, triggerPx: "3500", orderType: "Stop Market", reduceOnly: true, isPositionTpsl: true }]);
  assert.deepEqual(orders[0], { coin: "ETH", oid: 1, isBuy: true, size: 0, limitPx: 3850, triggerPx: 3500, tpsl: "sl", reduceOnly: true, wholePosition: true });

  const fills = parseFills([{ coin: "ETH", px: "2900", sz: "0.5", dir: "Close Short", closedPnl: "50", fee: "0.6", time: 1700000000000, oid: 9, tid: 10, startPosition: "-0.5" }]);
  assert.equal(fills[0].closedPnl, 50);
  assert.equal(fills[0].liquidation, false);
});

test("perps P&L per window is how far the perps P&L line moved, spot windows ignored", () => {
  const w = (points: [number, string][]) => ({ accountValueHistory: [], pnlHistory: points, vlm: "0" });
  const json = [
    ["day", w([[1, "0"], [2, "999"]])],
    ["perpDay", w([[1, "0.0"], [2, "12.5"], [3, "-4.25"]])],
    ["perpWeek", w([[1, "10"], [2, "40"]])],
    ["perpMonth", w([[1, "0"]])],
  ];
  assert.deepEqual(parsePerpPnl(json), { "24h": -4.25, "7d": 30, "30d": 0 });
  assert.deepEqual(parsePerpPnl(null), { "24h": 0, "7d": 0, "30d": 0 });
  assert.deepEqual(parsePerpPnl([["perpDay", { pnlHistory: [[1, "x"], [2, "3"]] }]]), { "24h": 0, "7d": 0, "30d": 0 });
});

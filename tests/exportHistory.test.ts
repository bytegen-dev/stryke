import assert from "node:assert/strict";
import { test } from "node:test";
import { exportRows, toCsv } from "../src/lib/paper/exportHistory.ts";
import type { DemoHistory } from "../src/lib/paper/history.ts";

const h: DemoHistory = {
  trades: [{ signature: "sigA", time: 1_700_000_000, order: 0, side: "buy", mint: "MINT", chain: "solana" as never, amount: 2_000_000n, decimals: 6, price: 1_500_000_000_000n, usd: 3_000_000n, pnl: 0n, tradeNumber: 0n }],
  closes: [{ signature: "sigB", time: 1_700_000_100, order: 1, market: "jup:SOL", side: "long", size: 100_000_000n, entryPx: 100_000_000_000_000n, exitPx: 110_000_000_000_000n, leverage: 5, marginIn: 20_000_000n, pnl: 9_000_000n, fees: 1_000_000n, funding: 0n, openedAt: 1_700_000_000, reason: "close" as never }],
  resets: [],
};

test("each trade becomes a row with its signature and an explorer link", () => {
  const rows = exportRows(h);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].signature, "sigA");
  assert.equal(rows[1].market, "jup:SOL");
  assert.equal(rows[1].resultUsd, "9.00");
  assert.match(rows[1].explorer, /tx\/sigB\?cluster=devnet$/);
});

test("the CSV has a header and one line per row", () => {
  const lines = toCsv(exportRows(h)).trim().split("\n");
  assert.equal(lines.length, 3);
  assert.ok(lines[0].startsWith("kind,time,market"));
});

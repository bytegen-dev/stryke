import { test } from "node:test";
import assert from "node:assert/strict";
import { parseRugcheck } from "../src/lib/tokens/rugcheck.ts";
import { auditFlags } from "../src/lib/tokens/project.ts";

const report = {
  mint: "Mint1111111111111111111111111111111111111111",
  insiderNetworks: [
    { id: "a", size: 48, type: "transfer", tokenAmount: 28954737171604569, currentHolding: 7606498765833410, activeAccounts: 48 },
    { id: "b", size: 5, type: "similar", tokenAmount: 100, currentHolding: 1000000000000000, activeAccounts: 2 },
  ],
  topHolders: [
    { address: "x", pct: 10.5, insider: false },
    { address: "y", pct: 4.25, insider: true },
    { address: "z", pct: 1.5, insider: true },
  ],
  risks: [{ name: "Mutable metadata", level: "warn", description: "x" }, { name: "", level: "warn" }, { name: "Low liquidity", level: 7 }],
};

test("reads the insider groups and flagged holders from a report", () => {
  const i = parseRugcheck(report, 88_000_000_000_000_000n);
  assert.ok(i);
  assert.equal(i.networks, 2);
  assert.equal(i.wallets, 53);
  assert.equal(i.largestNetwork, 48);
  assert.equal(i.flaggedTopHolders, 2);
  assert.equal(i.flaggedTopHoldersPercent, 5.75);
  assert.equal(i.heldPercent, 9.78);
  assert.deepEqual(i.risks, [{ name: "Mutable metadata", level: "warn" }]);
});

test("the share the groups hold is null when the supply is not known", () => {
  assert.equal(parseRugcheck(report, null)?.heldPercent, null);
});

test("anything that is not a report gives null, and a report with no groups reads as none", () => {
  assert.equal(parseRugcheck(null, 1n), null);
  assert.equal(parseRugcheck("nope", 1n), null);
  assert.equal(parseRugcheck({ error: "x" }, 1n), null);
  const none = parseRugcheck({ mint: "m", insiderNetworks: [], topHolders: [] }, 1000n);
  assert.equal(none?.networks, 0);
  assert.equal(none?.heldPercent, 0);
});

test("a flag is raised for linked wallets holding a real share, and for flagged big holders", () => {
  const base = { mintAuthorityRenounced: true, freezeAuthorityRenounced: true, extensions: [], website: "https://x.io", twitter: null, telegram: null, discord: null, github: null, top10HolderPercent: 10 };
  const flags = auditFlags({ ...base, insiders: parseRugcheck(report, 88_000_000_000_000_000n) });
  assert.equal(flags.filter((f) => f.startsWith("RugCheck")).length, 2);
  const quiet = auditFlags({ ...base, insiders: parseRugcheck({ mint: "m", insiderNetworks: [{ size: 3, currentHolding: 1 }], topHolders: [] }, 1_000_000n) });
  assert.equal(quiet.filter((f) => f.startsWith("RugCheck")).length, 0);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { privateKeyToAccount } from "viem/accounts";
import { cleanCopyProposal, readCopyProposal } from "../src/lib/agent/copyProposal.ts";
import { changeTypedData, describeChange, parseChange, signerOf } from "../src/lib/copy/change.ts";
import { SIGNATURE_FRESH_MS, signatureAllows } from "../src/lib/copy/signature.ts";
import type { CopySub } from "../src/lib/copy/store.ts";
import { runTool, TOOLS, type ToolContext } from "../src/lib/agent/tools.ts";
import type { Trader } from "../src/lib/perps/traders.ts";

const LEAD = "0x1111111111111111111111111111111111111111";
const key = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d" as const;
const owner = privateKeyToAccount(key);
const sub = (over: Partial<CopySub> = {}): CopySub => ({ id: "s1", accountId: "acc", mode: "live", wallet: owner.address.toLowerCase(), lead: LEAD, leadName: "Whale", settings: { sizing: "fixed", amount: 50, leverage: 5, maxEntry: 100, skip: [] }, confirm: false, notify: true, status: "active", cursorMs: 0, createdAt: 1, ...over });
const follow = (over: Record<string, unknown> = {}) => ({ action: "follow", mode: "live", lead: LEAD, wallet: owner.address, sizing: "fixed", amount: 50, leverage: 5, ...over });

test("a follow is checked: a live one needs the wallet it trades for, a watch one needs no numbers", () => {
  const live = parseChange(follow(), []);
  assert.ok(live.ok && live.change.action === "follow" && live.change.wallet === owner.address.toLowerCase());
  assert.equal(live.ok && signerOf(live.change, null), owner.address.toLowerCase());
  assert.match((parseChange(follow({ wallet: undefined }), []) as { error: string }).error, /EVM wallet/);
  assert.match((parseChange(follow({ lead: "nope" }), []) as { error: string }).error, /address/);
  assert.match((parseChange(follow({ amount: 1 }), []) as { error: string }).error, /at least/);
  assert.match((parseChange(follow({ wallet: LEAD }), []) as { error: string }).error, /own wallet/);
  const watch = parseChange({ action: "follow", mode: "watch", lead: LEAD }, []);
  assert.ok(watch.ok && watch.change.action === "follow" && watch.change.confirm === false);
  assert.equal(watch.ok && signerOf(watch.change, null), null);
});

test("stop and edit only reach the person's own active copies, and a watch follow cannot ask first", () => {
  const mine = [sub(), sub({ id: "s2", mode: "watch", wallet: "" }), sub({ id: "s3", status: "stopped" })];
  assert.match((parseChange({ action: "stop", subId: "zzz" }, mine) as { error: string }).error, /not found/);
  assert.match((parseChange({ action: "stop", subId: "s3" }, mine) as { error: string }).error, /already stopped/);
  assert.match((parseChange({ action: "edit", subId: "s1" }, mine) as { error: string }).error, /what to change/);
  assert.match((parseChange({ action: "edit", subId: "s2", confirm: true }, mine) as { error: string }).error, /watch only/);
  const edit = parseChange({ action: "edit", subId: "s1", confirm: true }, mine);
  assert.ok(edit.ok && signerOf(edit.change, edit.sub) === owner.address.toLowerCase());
  const edit2 = parseChange({ action: "edit", subId: "s2", notify: false }, mine);
  assert.ok(edit2.ok && signerOf(edit2.change, edit2.sub) === null);
});

test("the wallet's signature allows exactly that change, once, while it is recent", async () => {
  const parsed = parseChange(follow(), []);
  assert.ok(parsed.ok);
  const now = 1_700_000_000_000;
  const sign = (c = parsed.change, nonce = now) => owner.signTypedData({ ...changeTypedData(c, null, nonce) } as Parameters<typeof owner.signTypedData>[0]);
  const good = await sign();
  assert.equal(await signatureAllows(parsed.change, null, now, good, now + 1000), true);
  // Another amount, another trader, a later nonce or a stranger's signature do not pass.
  const other = parseChange(follow({ amount: 60 }), []);
  assert.ok(other.ok);
  assert.equal(await signatureAllows(other.change, null, now, good, now), false);
  assert.equal(await signatureAllows(parsed.change, null, now + 1, good, now), false);
  const stranger = privateKeyToAccount("0x8b3a350cf5c34c9194ca85829a2df0ec3153be0318b5e2d3348e872092edffba");
  const bad = await stranger.signTypedData({ ...changeTypedData(parsed.change, null, now) } as Parameters<typeof stranger.signTypedData>[0]);
  assert.equal(await signatureAllows(parsed.change, null, now, bad, now), false);
  assert.equal(await signatureAllows(parsed.change, null, now, good, now + SIGNATURE_FRESH_MS + 1), false);
  assert.equal(await signatureAllows(parsed.change, null, undefined, undefined, now), false);
  // A change that trades nothing of theirs needs no signature.
  const demo = parseChange(follow({ mode: "demo" }), []);
  assert.ok(demo.ok);
  assert.equal(await signatureAllows(demo.change, null, undefined, undefined, now), true);
});

test("a CoTrader's copy suggestion says what it does, and a duplicate follow is refused", () => {
  const ok = cleanCopyProposal({ action: "follow", mode: "live", lead: LEAD, leadName: "Whale", wallet: owner.address, sizing: "fixed", amount: 50, leverage: 5, confirm: true }, []);
  assert.ok(ok.ok);
  assert.match(ok.ok ? ok.proposal.summary : "", /Copy with real money: Whale \(0x1111…1111\), \$50 margin for each trade, 5x, at most \$50 an entry, ask me first/);
  assert.equal(describeChange({ action: "stop", subId: "s1" }, sub()), "Stop following Whale (0x1111…1111)");
  const dup = cleanCopyProposal({ action: "follow", mode: "live", lead: LEAD, wallet: owner.address, sizing: "fixed", amount: 50, leverage: 5 }, [sub()]);
  assert.ok(!dup.ok);
  // A stored suggestion comes back only in the shape it was made.
  assert.deepEqual(readCopyProposal(ok.ok ? JSON.parse(JSON.stringify(ok.proposal)) : null), ok.ok ? ok.proposal : null);
  assert.equal(readCopyProposal({ kind: "copy", summary: "x", change: { action: "follow", lead: "bad", mode: "live", settings: {} } }), null);
});

test("propose_copy only suggests: it needs a wallet for a live copy, and get_top_traders and get_trader only read", async () => {
  const proposals: unknown[] = [];
  const t: Trader = { address: LEAD, name: "Whale", accountValue: 1_000_000, pnl: { day: 1, week: 2, month: 3, allTime: 4 }, roi: { day: 0.01, week: 0.02, month: 0.5, allTime: 2 }, volume: { day: 5, week: 6, month: 7, allTime: 8 } };
  const base: ToolContext = {
    watches: [],
    alerts: [],
    names: async () => ({}),
    propose: (p) => (proposals.push(p), true),
    copies: async () => ({ subs: [sub()], events: [] }),
    topTraders: async () => [t],
    trader: async (q) => (q === "Whale" ? { trader: t, positions: [], fills: [] } : null),
  };
  const args = { action: "follow", trader: "0x2222222222222222222222222222222222222222", kind: "live", sizing: "fixed", amount: 50, leverage: 5 };
  assert.match(JSON.parse(await runTool("propose_copy", args, base)).error, /EVM wallet/);
  const ok = JSON.parse(await runTool("propose_copy", args, { ...base, perpsWallet: owner.address }));
  assert.equal(ok.suggested, true);
  assert.equal(proposals.length, 1);
  assert.match(JSON.parse(await runTool("propose_copy", { action: "stop", id: "nope" }, base)).error, /not found/);
  const top = JSON.parse(await runTool("get_top_traders", { window: "week", sort: "roi" }, base));
  assert.equal(top.traders[0].name, "Whale");
  assert.equal(top.traders[0].return_percent.month, 50);
  assert.equal(JSON.parse(await runTool("get_trader", { trader: "Whale" }, base)).address, LEAD);
  assert.match(JSON.parse(await runTool("get_trader", { trader: "nobody" }, base)).error, /No trader/);
  assert.match(TOOLS.find((x) => x.name === "propose_copy")?.description ?? "", /changes nothing/);
});

test("a waiting copy's orders become the dialogs that place them", async () => {
  const { reviewProposals } = await import("../src/lib/copy/review.ts");
  const flip = reviewProposals({ dir: "Long > Short", side: "short", orders: [{ action: "close", market: "xyz:TSLA", fraction: 0.5 }, { action: "open", market: "xyz:TSLA", side: "short", margin: 100, leverage: 5 }] }, false);
  assert.deepEqual(flip.map((p) => [p.action, p.symbol, p.side, p.live]), [["close", "TSLA", "long", false], ["open", "TSLA", "short", false]]);
  assert.equal(flip[0].fraction, 0.5);
  assert.equal(flip[1].margin, 100);
});

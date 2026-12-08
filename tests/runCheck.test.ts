import assert from "node:assert/strict";
import { test } from "node:test";
import { parseTrades, type HeliusTx } from "../src/lib/chain/trades.ts";
import { createNotifier } from "../src/lib/push/notify.ts";
import { SOL_MINT, type PriceSeries } from "../src/lib/prices/prices.ts";
import { runCheck } from "../src/lib/server/runCheck.ts";
import { getStores } from "../src/lib/server/stores.ts";
import type { CheckDeps } from "../src/lib/watch/check.ts";

const W = "Wallet1111111111111111111111111111111111111";
const COIN = "CoinMint11111111111111111111111111111111111";
const NOW = 1_795_300_000;
const HOUR = 3600;

const tx = (signature: string, time: number, moves: Record<string, number>, lamports = 0): HeliusTx => ({
  signature,
  timestamp: time,
  feePayer: "Other",
  fee: 5000,
  accountData: [{ account: W, nativeBalanceChange: lamports, tokenBalanceChanges: Object.entries(moves).map(([mint, n]) => ({ userAccount: W, mint, rawTokenAmount: { tokenAmount: String(Math.round(n * 1e6)), decimals: 6 } })) }],
});

function world() {
  const txs: HeliusTx[] = [tx("buy1", NOW - 30 * HOUR, { [COIN]: 1000 }, -2e9)];
  const price = { usd: 0.2 };
  const reads: (string | undefined)[] = [];
  const deps = (now = NOW): CheckDeps => ({
    history: async (wallet, o) => {
      reads.push(o.untilSignature);
      const i = o.untilSignature ? txs.findIndex((t) => t.signature === o.untilSignature) : -1;
      const out = i >= 0 ? txs.slice(0, i) : [...txs];
      return { ...parseTrades(wallet, out), newestSig: out[0]?.signature ?? null, count: out.length };
    },
    prices: async (mint) => ({ source: "t", candles: [{ t: NOW - 600, h: 1, l: 1, c: mint === SOL_MINT ? 100 : price.usd }] }) as PriceSeries,
    now: () => now,
  });
  return { txs, price, reads, deps };
}

/** An account with a watch, in the process-wide memory stores (there is no DATABASE_URL in tests). */
async function setup(rules = {}) {
  const { accounts, watches } = getStores();
  const account = await accounts.upsertByWallet(`runcheck-${Math.random().toString(36).slice(2)}`);
  const added = await watches.add(account.id, "solana", W, rules, "SOL");
  if (!added.ok) throw new Error("could not add the watch");
  return { account, watch: added.watch, watches };
}

/** Replaces the notifier with one that records what it was asked to send, so no real push is attempted. */
function recordPushes() {
  const sent: { endpoint: string; message: string }[] = [];
  (globalThis as { __replayNotifier?: unknown }).__replayNotifier = createNotifier(getStores().push, async (sub, message) => void sent.push({ endpoint: sub.endpoint, message }));
  return sent;
}

test("a check stores what it found, and the first one is silent", async () => {
  const w = world();
  const { watch, watches, account } = await setup({ stopAlertPct: 30 });
  w.price.usd = 0.1; // down 50% already
  const r = await runCheck(watch, w.deps());
  assert.equal(r.baseline, true);
  assert.deepEqual(r.newAlerts, []);
  assert.equal(r.watch.view.length, 1);
  const saved = await watches.get(account.id, watch.id);
  assert.equal(saved?.state?.newestSig, "buy1");
  assert.equal(saved?.view.length, 1);
  assert.equal((await watches.listAlerts(account.id, 10)).length, 0);
});

test("a rule met later is stored once and pushed to the account's browsers, and the next check is not told again", async () => {
  const sent = recordPushes();
  const w = world();
  const { watch, watches, account } = await setup({ stopAlertPct: 30 });
  await getStores().push.add(account.id, { endpoint: "https://push.example/me", p256dh: "p", auth: "a" });
  await runCheck(watch, w.deps());
  w.price.usd = 0.1;
  let current = (await watches.get(account.id, watch.id))!;
  const r = await runCheck(current, w.deps(NOW + 60));
  assert.deepEqual(r.newAlerts.map((a) => a.kind), ["stop"]);
  assert.equal(sent.length, 1);
  assert.equal(sent[0].endpoint, "https://push.example/me");
  const note = JSON.parse(sent[0].message);
  assert.equal(note.title, "Cadet");
  assert.match(note.body, /is down 50%/);
  assert.equal((await watches.listAlerts(account.id, 10)).length, 1);
  current = (await watches.get(account.id, watch.id))!;
  const again = await runCheck(current, w.deps(NOW + 120));
  assert.deepEqual(again.newAlerts, []);
  assert.equal(sent.length, 1);
});

test("a wallet checked a moment ago is left alone, unless the caller says it may be checked at once", async () => {
  const w = world();
  const { watch, watches, account } = await setup();
  await runCheck(watch, w.deps());
  const current = (await watches.get(account.id, watch.id))!;
  const reads = w.reads.length;
  const recent = await runCheck(current, w.deps(NOW + 5));
  assert.equal(recent.skipped, "recent");
  assert.equal(w.reads.length, reads); // nothing was read
  const forced = await runCheck(current, w.deps(NOW + 5), { minGapSeconds: 0 });
  assert.equal(forced.skipped, undefined);
  assert.equal(w.reads.length, reads + 1);
});

test("the same wallet is never checked twice at once", async () => {
  const w = world();
  const { watch } = await setup();
  const slow: CheckDeps = { ...w.deps(), history: async (...a) => { await new Promise((r) => setTimeout(r, 40)); return w.deps().history(...a); } };
  const [one, two] = await Promise.all([runCheck(watch, slow), runCheck(watch, slow)]);
  assert.deepEqual([one.skipped, two.skipped].sort(), [undefined, "running"].sort());
});

test("a wallet that cannot be read is reported, the failure is remembered so the card is not stuck reading, and it can be checked again", async () => {
  const { watch, watches, account } = await setup();
  const broken: CheckDeps = { history: async () => { throw new Error("helius down"); }, prices: async () => null, now: () => NOW };
  const r = await runCheck(watch, broken);
  assert.match(r.error ?? "", /tried again/);
  const failed = (await watches.get(account.id, watch.id))!;
  // The failed check still records that it ran and why, so a wallet is never stuck on "reading for the first time".
  assert.equal(failed.state?.checkedAt, NOW);
  assert.match(failed.state?.lastError ?? "", /tried again/);
  const ok = await runCheck(failed, world().deps(), { minGapSeconds: 0 });
  assert.equal(ok.error, undefined);
  // A successful check clears the error.
  assert.equal((await watches.get(account.id, watch.id))?.state?.lastError ?? null, null);
});

test("the time zone the page sends is remembered for the checks that run without it", async () => {
  const w = world();
  const { watch, watches, account } = await setup();
  await runCheck(watch, w.deps(), { utcOffsetMinutes: 120 });
  assert.equal((await watches.get(account.id, watch.id))?.utcOffsetMinutes, 120);
  const current = (await watches.get(account.id, watch.id))!;
  await runCheck(current, w.deps(NOW + 100), { minGapSeconds: 0 }); // a scheduler run: no offset given
  assert.equal((await watches.get(account.id, watch.id))?.utcOffsetMinutes, 120);
});

test("two accounts watching the same wallet end up with the same figures: syncing one syncs the other's copy", async () => {
  const w = world();
  const { watches } = getStores();
  const a = await watches.add((await getStores().accounts.upsertByWallet(`twin-a-${Math.random()}`)).id, "solana", W, {}, "SOL");
  const b = await watches.add((await getStores().accounts.upsertByWallet(`twin-b-${Math.random()}`)).id, "solana", W, {}, "SOL");
  if (!a.ok || !b.ok) throw new Error("could not add the watches");
  const r = await runCheck(a.watch, w.deps(), { minGapSeconds: 0 });
  assert.equal(r.error, undefined);
  const copy = await watches.get(b.watch.accountId, b.watch.id);
  assert.ok(copy?.state, "the other account's copy was synced too");
  assert.equal(copy!.state!.checkedAt, NOW);
  const mine = await watches.get(a.watch.accountId, a.watch.id);
  assert.deepEqual(copy!.view, mine!.view);
  assert.equal(copy!.state!.nativeBalance ?? null, mine!.state!.nativeBalance ?? null);
});

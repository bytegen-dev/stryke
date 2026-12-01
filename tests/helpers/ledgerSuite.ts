import assert from "node:assert/strict";
import { test } from "node:test";
import type { Ledger } from "../../src/lib/credits/ledger.ts";

/** What a ledger test needs: the ledger, and a way to get a fresh account (the database version needs its account rows to exist). */
export interface LedgerRig {
  ledger: Ledger;
  newAccount: () => Promise<string>;
}

/** The ledger's rules, as tests that every implementation has to pass: the same ones run on the in-memory ledger and on Postgres. */
export function ledgerSuite(label: string, make: () => Promise<LedgerRig>): void {
  test(`${label}: a balance is the sum of the account's entries, and accounts are kept apart`, async () => {
    const { ledger: l, newAccount } = await make();
    const [A, B] = [await newAccount(), await newAccount()];
    assert.equal(await l.balance(A), 0);
    await l.grant(A, 100, { reason: "monthly allowance" });
    await l.grant(B, 5, { reason: "monthly allowance" });
    assert.equal(await l.balance(A), 100);
    assert.equal(await l.balance(B), 5);
  });

  test(`${label}: a spend takes credits when the balance covers it, and is refused when it does not`, async () => {
    const { ledger: l, newAccount } = await make();
    const A = await newAccount();
    await l.grant(A, 10, { reason: "start" });
    const ok = await l.spend(A, 4, { reason: "call scorecard" });
    assert.ok(ok.ok && ok.balance === 6);
    assert.deepEqual(await l.spend(A, 7, { reason: "too much" }), { ok: false, reason: "insufficient", balance: 6 });
    assert.equal(await l.balance(A), 6);
  });

  test(`${label}: asking again with the same key returns the first answer and charges nothing more`, async () => {
    const { ledger: l, newAccount } = await make();
    const [A, B] = [await newAccount(), await newAccount()];
    await l.grant(A, 10, { reason: "start", idemKey: "g1" });
    assert.equal((await l.grant(A, 10, { reason: "start", idemKey: "g1" })).repeat, true);
    const first = await l.spend(A, 3, { reason: "score", idemKey: "req-1" });
    const again = await l.spend(A, 3, { reason: "score", idemKey: "req-1" });
    assert.ok(first.ok && again.ok);
    assert.equal(again.ok && again.repeat, true);
    assert.equal(again.ok && again.entryId, first.ok ? first.entryId : -1);
    assert.equal(await l.balance(A), 7);
    // The same key on another account is another request.
    await l.grant(B, 10, { reason: "start" });
    const other = await l.spend(B, 3, { reason: "score", idemKey: "req-1" });
    assert.ok(other.ok && !other.repeat);
  });

  test(`${label}: a hold sets credits aside, and settling at the real cost gives the rest back, once`, async () => {
    const { ledger: l, newAccount } = await make();
    const A = await newAccount();
    await l.grant(A, 20, { reason: "start" });
    const h = await l.hold(A, 10, { reason: "score 10 coins" });
    assert.ok(h.ok);
    const holdId = h.ok ? h.holdId : "";
    assert.equal(await l.balance(A), 10);
    assert.deepEqual(await l.settle(holdId, 4), { ok: true, balance: 16, refunded: 6 });
    assert.deepEqual(await l.settle(holdId, 4), { ok: false, reason: "already-closed" });
    assert.deepEqual(await l.release(holdId), { ok: false, reason: "already-closed" });
    assert.equal(await l.balance(A), 16);
  });

  test(`${label}: a job that used all of its hold closes it too, with nothing to give back`, async () => {
    const { ledger: l, newAccount } = await make();
    const A = await newAccount();
    await l.grant(A, 10, { reason: "start" });
    const h = await l.hold(A, 6, { reason: "job" });
    assert.ok(h.ok);
    assert.deepEqual(await l.settle(h.ok ? h.holdId : "", 6), { ok: true, balance: 4, refunded: 0 });
    assert.deepEqual(await l.release(h.ok ? h.holdId : ""), { ok: false, reason: "already-closed" });
  });

  test(`${label}: a hold is refused when short, a job that cost more than was held is not quietly charged, and an unknown hold is refused`, async () => {
    const { ledger: l, newAccount } = await make();
    const A = await newAccount();
    await l.grant(A, 5, { reason: "start" });
    assert.deepEqual(await l.hold(A, 6, { reason: "big job" }), { ok: false, reason: "insufficient", balance: 5 });
    const h = await l.hold(A, 5, { reason: "job" });
    assert.ok(h.ok);
    assert.deepEqual(await l.settle(h.ok ? h.holdId : "", 6), { ok: false, reason: "over-hold" });
    assert.equal(await l.balance(A), 0); // still held: the caller decides what to do
    assert.deepEqual(await l.settle("hold_nope", 1), { ok: false, reason: "unknown-hold" });
  });

  test(`${label}: releasing a hold gives everything back, and a held job with the same key is held once`, async () => {
    const { ledger: l, newAccount } = await make();
    const A = await newAccount();
    await l.grant(A, 10, { reason: "start" });
    const h1 = await l.hold(A, 6, { reason: "job", idemKey: "job-1" });
    const h2 = await l.hold(A, 6, { reason: "job", idemKey: "job-1" });
    assert.ok(h1.ok && h2.ok);
    assert.equal(h2.ok && h2.holdId, h1.ok ? h1.holdId : "");
    assert.equal(await l.balance(A), 4);
    assert.deepEqual(await l.release(h1.ok ? h1.holdId : ""), { ok: true, balance: 10, refunded: 6 });
  });

  test(`${label}: a refund gives credits back for something already charged`, async () => {
    const { ledger: l, newAccount } = await make();
    const A = await newAccount();
    await l.grant(A, 10, { reason: "start" });
    await l.spend(A, 3, { reason: "score" });
    assert.equal((await l.refund(A, 3, { reason: "the job failed", idemKey: "refund-1" })).balance, 10);
    assert.equal((await l.refund(A, 3, { reason: "the job failed", idemKey: "refund-1" })).repeat, true);
    assert.equal(await l.balance(A), 10);
  });

  test(`${label}: credits are whole numbers above zero`, async () => {
    const { ledger: l, newAccount } = await make();
    const A = await newAccount();
    await assert.rejects(l.grant(A, 0, { reason: "x" }), RangeError);
    await assert.rejects(l.grant(A, 1.5, { reason: "x" }), RangeError);
    await assert.rejects(l.spend(A, -2, { reason: "x" }), RangeError);
    await assert.rejects(l.hold(A, 0, { reason: "x" }), RangeError);
  });

  test(`${label}: many spends at once never take more than the balance`, async () => {
    const { ledger: l, newAccount } = await make();
    const A = await newAccount();
    await l.grant(A, 10, { reason: "start" });
    const results = await Promise.all(Array.from({ length: 6 }, (_, i) => l.spend(A, 3, { reason: "burst", idemKey: `k${i}` })));
    assert.equal(results.filter((r) => r.ok).length, 3); // 10 credits pay for three spends of 3
    assert.equal(await l.balance(A), 1);
  });

  test(`${label}: the same request sent many times at once is charged once`, async () => {
    const { ledger: l, newAccount } = await make();
    const A = await newAccount();
    await l.grant(A, 10, { reason: "start" });
    const results = await Promise.all(Array.from({ length: 4 }, () => l.spend(A, 3, { reason: "double click", idemKey: "same" })));
    assert.ok(results.every((r) => r.ok));
    assert.equal(results.filter((r) => r.ok && !r.repeat).length, 1);
    assert.equal(await l.balance(A), 7);
  });

  test(`${label}: closing a hold twice at once closes it once`, async () => {
    const { ledger: l, newAccount } = await make();
    const A = await newAccount();
    await l.grant(A, 10, { reason: "start" });
    const h = await l.hold(A, 6, { reason: "job" });
    assert.ok(h.ok);
    const id = h.ok ? h.holdId : "";
    const results = await Promise.all([l.settle(id, 2), l.settle(id, 2), l.release(id)]);
    assert.equal(results.filter((r) => r.ok).length, 1);
    assert.equal(results.filter((r) => !r.ok && r.reason === "already-closed").length, 2);
  });
}

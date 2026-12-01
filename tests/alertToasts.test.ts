import assert from "node:assert/strict";
import { test } from "node:test";
import { MAX_TOASTS, newAlertsToShow, RECENT_SECONDS } from "../src/lib/alertToasts.ts";
import { CHIMES, gainFor } from "../src/lib/sound.ts";
import type { StoredAlert } from "../src/lib/watch/types.ts";

const NOW = 1_795_300_000;
const alert = (id: number, over: Partial<StoredAlert> = {}): StoredAlert => ({ id, accountId: "a", watchId: "w", key: `k${id}`, kind: "trim", severity: "warn", title: `T${id}`, body: `B${id}`, at: NOW - 10, read: false, ...over });

test("the first look announces nothing and only notes the newest alert", () => {
  const b = newAlertsToShow([alert(1), alert(7), alert(3)], null, NOW);
  assert.deepEqual(b.toasts, []);
  assert.equal(b.tone, null);
  assert.equal(b.newestId, 7);
  assert.deepEqual(newAlertsToShow([], null, NOW), { toasts: [], tone: null, newestId: null, opened: [] });
});

test("only alerts newer than the last seen, and recent, are announced, oldest first", () => {
  const b = newAlertsToShow([alert(5), alert(4), alert(3, { at: NOW - RECENT_SECONDS - 1 }), alert(2)], 3, NOW);
  assert.deepEqual(b.toasts.map((t) => t.id), ["alert:4", "alert:5"]);
  assert.equal(b.newestId, 5);
  // Alerts that happened while away are skipped but still counted as seen.
  const away = newAlertsToShow([alert(9, { at: NOW - 3600 })], 3, NOW);
  assert.deepEqual(away.toasts, []);
  assert.equal(away.newestId, 9);
});

test("nothing new leaves the seen alert where it was", () => {
  const b = newAlertsToShow([alert(2), alert(1)], 5, NOW);
  assert.deepEqual(b.toasts, []);
  assert.equal(b.newestId, 5);
});

test("a big batch is folded into a few messages with one that says how many were left", () => {
  const b = newAlertsToShow([1, 2, 3, 4, 5].map((i) => alert(10 + i)), 10, NOW);
  assert.equal(b.toasts.length, MAX_TOASTS);
  assert.deepEqual(b.toasts.slice(0, 2).map((t) => t.id), ["alert:11", "alert:12"]);
  assert.match(b.toasts[2].title, /^3 more alerts$/);
});

test("the batch has one sound, in the tone of its most serious alert", () => {
  assert.equal(newAlertsToShow([alert(2, { kind: "trim" }), alert(3, { kind: "stop", severity: "alert" })], 1, NOW).tone, "bad");
  assert.equal(newAlertsToShow([alert(2, { kind: "trim" })], 1, NOW).tone, "good");
  assert.equal(newAlertsToShow([alert(2, { kind: "opened", severity: "info" })], 1, NOW).tone, "muted");
  assert.ok(newAlertsToShow([alert(2)], 1, NOW).toasts.every((t) => t.silent));
});

test("volume maps to a gain that is silent at zero, rises with the setting, and has a ceiling", () => {
  assert.equal(gainFor(0), 0);
  assert.ok(gainFor(30) < gainFor(60) && gainFor(60) < gainFor(100));
  assert.equal(gainFor(100), 0.25);
  assert.equal(gainFor(500), 0.25);
  assert.equal(gainFor(-10), 0);
  assert.ok(Object.values(CHIMES).every((notes) => notes.length >= 1 && notes.every((hz) => hz > 100 && hz < 2000)));
});

test("a position that has just opened is handed on to the CoTrader once, and an old or unrelated alert is not", () => {
  const opened = (id: number, at: number, mint?: string): StoredAlert => alert(id, { at, kind: "opened", ...(mint ? { mint } : {}) });
  const b = newAlertsToShow([opened(4, NOW - 10, "MintA"), opened(5, NOW - 10), opened(6, NOW - 9999, "MintB"), alert(7, { at: NOW - 5 })], 3, NOW);
  assert.deepEqual(b.opened.map((a) => a.id), [4]); // the one with a token and a recent time
  assert.deepEqual(newAlertsToShow([opened(4, NOW - 10, "MintA")], 4, NOW).opened, []); // already seen
  assert.deepEqual(newAlertsToShow([opened(4, NOW - 10, "MintA")], null, NOW).opened, []); // the first look announces nothing
});

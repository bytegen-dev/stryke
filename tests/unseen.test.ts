import assert from "node:assert/strict";
import { test } from "node:test";
import { newestAlertId, unseenAlerts } from "../src/lib/watch/unseen.ts";

const alerts = [{ id: 9 }, { id: 7 }, { id: 4 }, { id: 2 }];

test("the newest alert's number, or 0 when there are none", () => {
  assert.equal(newestAlertId(alerts), 9);
  assert.equal(newestAlertId([]), 0);
});

test("alerts after the last one looked at are unseen, and a first look from a browser starts at zero", () => {
  assert.deepEqual(unseenAlerts(alerts, 4).map((a) => a.id), [9, 7]);
  assert.deepEqual(unseenAlerts(alerts, 9), []);
  assert.deepEqual(unseenAlerts(alerts, 0).length, 4);
  assert.deepEqual(unseenAlerts(alerts, null), []);
  assert.deepEqual(unseenAlerts([], 3), []);
});

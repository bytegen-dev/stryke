import assert from "node:assert/strict";
import { test } from "node:test";
import { freshFillsOf, leadsToListenTo } from "../src/lib/perps/fillFeed.ts";

const USER = "0xAbCdEf0123456789aBcDeF0123456789abcdef01";

test("a message of new fills names the trader, lowercase", () => {
  assert.equal(freshFillsOf({ channel: "userFills", data: { user: USER, fills: [{ coin: "BTC" }] } }), USER.toLowerCase());
});

test("the opening snapshot, empty or other messages are not news", () => {
  assert.equal(freshFillsOf({ channel: "userFills", data: { isSnapshot: true, user: USER, fills: [{}] } }), null);
  assert.equal(freshFillsOf({ channel: "userFills", data: { user: USER, fills: [] } }), null);
  assert.equal(freshFillsOf({ channel: "pong" }), null);
  assert.equal(freshFillsOf({ channel: "userFills", data: { user: "nobody", fills: [{}] } }), null);
  assert.equal(freshFillsOf(null), null);
});

test("the most followed traders are listened to, to the limit", () => {
  const followed = ["0xa", "0xb", "0xb", "0xc", "0xc", "0xc", "0xA"];
  assert.deepEqual(leadsToListenTo(followed, 2), ["0xc", "0xa"]);
  assert.deepEqual(leadsToListenTo([]), []);
});

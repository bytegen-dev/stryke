import assert from "node:assert/strict";
import { test } from "node:test";
import { messageAgo } from "../src/lib/agent/messageTime.ts";

const NOW = new Date(2026, 11, 1, 15, 0, 0).getTime();
const back = (seconds: number) => NOW - seconds * 1000;

test("a message is 'just now', then seconds, minutes and hours ago", () => {
  assert.equal(messageAgo(back(0), NOW), "just now");
  assert.equal(messageAgo(back(29), NOW), "just now");
  assert.equal(messageAgo(back(30), NOW), "30 seconds ago");
  assert.equal(messageAgo(back(59), NOW), "30 seconds ago");
  assert.equal(messageAgo(back(60), NOW), "1 minute ago");
  assert.equal(messageAgo(back(125), NOW), "2 minutes ago");
  assert.equal(messageAgo(back(3600), NOW), "1 hour ago");
  assert.equal(messageAgo(back(5 * 3600 + 59 * 60), NOW), "5 hours ago");
});

test("from six hours on it is the time of the message, with the day when it was not today", () => {
  const sameDay = messageAgo(back(6 * 3600), NOW);
  assert.match(sameDay, /\d{1,2}:\d{2}/);
  assert.doesNotMatch(sameDay, /ago/);
  assert.match(messageAgo(back(30 * 3600), NOW), /,/);
  assert.equal(messageAgo(NOW + 5000, NOW), "just now"); // a clock a little ahead is not a negative time
});

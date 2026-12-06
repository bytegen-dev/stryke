import assert from "node:assert/strict";
import { test } from "node:test";
import { gainText } from "../src/lib/gain.ts";

test("a small move shows with decimals instead of rounding to 0%", () => {
  assert.equal(gainText(-0.48), "-0.48%");
  assert.equal(gainText(0.07), "+0.07%");
});

test("the decimals thin out as the move grows", () => {
  assert.equal(gainText(3.26), "+3.3%");
  assert.equal(gainText(-14.8), "-15%");
  assert.equal(gainText(112.4), "+112%");
});

test("a move too small to show is nothing", () => {
  assert.equal(gainText(0), null);
  assert.equal(gainText(0.001), null);
});

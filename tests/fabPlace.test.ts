import assert from "node:assert/strict";
import { test } from "node:test";
import { clampY, DEFAULT_PLACE, nearestSide, readPlace } from "../src/lib/fabPlace.ts";

test("the button hugs the nearer edge after being let go", () => {
  assert.equal(nearestSide(100, 400), "left");
  assert.equal(nearestSide(300, 400), "right");
  assert.equal(nearestSide(200, 400), "right");
});

test("a height stays on the screen", () => {
  assert.equal(clampY(-50, 56, 800, 64, 16), 64);
  assert.equal(clampY(900, 56, 800, 64, 16), 728);
  assert.equal(clampY(300, 56, 800, 64, 16), 300);
  // A screen too short for the button still gives a place.
  assert.equal(clampY(10, 56, 100, 64, 16), 64);
});

test("a saved place is read back, and a damaged one gives the starting place", () => {
  assert.deepEqual(readPlace('{"side":"left","y":240}'), { side: "left", y: 240 });
  assert.deepEqual(readPlace('{"side":"right","y":null}'), { side: "right", y: null });
  assert.deepEqual(readPlace('{"side":"top","y":1}'), DEFAULT_PLACE);
  assert.deepEqual(readPlace("not json"), DEFAULT_PLACE);
  assert.deepEqual(readPlace(null), DEFAULT_PLACE);
});

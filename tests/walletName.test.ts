import assert from "node:assert/strict";
import test from "node:test";
import { nextConnectedName } from "../src/lib/watch/name.ts";

test("the first connected wallet is just Connected wallet", () => {
  assert.equal(nextConnectedName([]), "Connected wallet");
  assert.equal(nextConnectedName(["Replay wallet", "Main"]), "Connected wallet");
});

test("the next ones are numbered from 2, skipping numbers in use", () => {
  assert.equal(nextConnectedName(["Connected wallet"]), "Connected wallet 2");
  assert.equal(nextConnectedName(["Connected wallet", "Connected wallet 2"]), "Connected wallet 3");
  assert.equal(nextConnectedName(["Connected wallet", "Connected wallet 3"]), "Connected wallet 2");
});

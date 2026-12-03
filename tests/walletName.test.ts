import assert from "node:assert/strict";
import test from "node:test";
import { nextConnectedName } from "../src/lib/watch/name.ts";

test("the first connected wallet is just My wallet", () => {
  assert.equal(nextConnectedName([]), "My wallet");
  assert.equal(nextConnectedName(["Replay wallet", "Main"]), "My wallet");
});

test("the next ones are numbered from 2, skipping numbers in use; wallets named before keep their names", () => {
  assert.equal(nextConnectedName(["My wallet"]), "My wallet 2");
  assert.equal(nextConnectedName(["My wallet", "My wallet 2"]), "My wallet 3");
  assert.equal(nextConnectedName(["My wallet", "My wallet 3"]), "My wallet 2");
  assert.equal(nextConnectedName(["Connected wallet", "Connected wallet 2"]), "My wallet");
});

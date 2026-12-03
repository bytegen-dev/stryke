import assert from "node:assert/strict";
import test from "node:test";
import { isDefaultName, nextConnectedName, privyWalletName } from "../src/lib/watch/name.ts";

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

test("Privy wallets are named by kind and place: My SOL wallet, My SOL wallet 2, My EVM wallet", () => {
  assert.equal(privyWalletName("SOL", 1), "My SOL wallet");
  assert.equal(privyWalletName("SOL", 2), "My SOL wallet 2");
  assert.equal(privyWalletName("EVM", 1), "My EVM wallet");
  assert.equal(privyWalletName("EVM", 3), "My EVM wallet 3");
});

test("default names give way to the newer ones; names the person chose do not", () => {
  for (const n of ["My wallet", "My wallet 2", "EVM wallet", "New wallet", "Imported wallet", "My EVM wallet 2"]) assert.equal(isDefaultName(n), true, n);
  for (const n of ["Main", "Trading", "Replay wallet", "My wallet for memes"]) assert.equal(isDefaultName(n), false, n);
});

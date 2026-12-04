import assert from "node:assert/strict";
import test from "node:test";
import { privateKeyToAccount } from "viem/accounts";
import { recoverMessageAddress } from "viem";
import { checkSigned, ledgerKey, parseAction, perpMessage, SIGN_WINDOW_S, type PerpAction } from "../src/lib/perps/signed.ts";
import { createMemoryPaperPerpsStore } from "../src/lib/perps/store.ts";

const wallet = privateKeyToAccount("0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d");
const other = privateKeyToAccount("0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a");
const recover = (message: string, signature: `0x${string}`) => recoverMessageAddress({ message, signature });
const now = 1_800_000_000;
const order: PerpAction = { action: "open", market: "BTC", side: "long", margin: 100, leverage: 5, stopPx: 50_000 };

/** What the page sends: the order as the server reads it, signed by `by` for `address`. */
async function signed(by = wallet, address = wallet.address, a: PerpAction = order, time = now, nonce = "abcdef0123456789") {
  const o = parseAction(a)!;
  const signature = await by.signMessage({ message: perpMessage(o, address, time, nonce) });
  return JSON.parse(JSON.stringify({ ...o, wallet: address, time, nonce, signature })) as Record<string, unknown>;
}

test("a signed order is accepted, with the wallet in lower case and the order as it was signed", async () => {
  const r = await checkSigned(await signed(), now + 5, recover);
  assert.equal(r.ok, true);
  if (r.ok) {
    assert.equal(r.wallet, wallet.address.toLowerCase());
    assert.deepEqual(r.action, parseAction(order));
  }
});

test("an order changed after signing is refused: the signature no longer matches", async () => {
  const body = await signed();
  body.leverage = 40;
  const r = await checkSigned(body, now, recover);
  assert.equal(r.ok, false);
});

test("a signature by another wallet is refused", async () => {
  const r = await checkSigned(await signed(other, wallet.address), now, recover);
  assert.deepEqual(r, { ok: false, error: "That signature isn't from this wallet. Place the order again." });
});

test("an old signature is refused, and a missing one asks for it", async () => {
  const late = await checkSigned(await signed(), now + SIGN_WINDOW_S + 1, recover);
  assert.deepEqual(late, { ok: false, error: "That signature has expired. Place the order again." });
  const body = await signed();
  delete body.signature;
  assert.deepEqual(await checkSigned(body, now, recover), { ok: false, error: "Sign the order with your wallet, then try again." });
});

test("the message says what the order does, in words, and carries the order itself", () => {
  const text = perpMessage(parseAction(order)!, wallet.address, now, "abcdef0123456789");
  assert.match(text, /Open a long on BTC: 100 USDC at 5x/);
  assert.match(text, /no real money moves/);
  assert.match(text, /"leverage":5/);
});

test("each wallet's paper account has its own key; the one from before moves to the first wallet, once", async () => {
  assert.equal(ledgerKey("acc", null), "acc");
  assert.equal(ledgerKey("acc", "0xAbC"), "acc:0xabc");
  const store = createMemoryPaperPerpsStore();
  await store.update("acc", 1, (a) => ({ account: { ...a, balance: 123 }, result: null }));
  assert.equal(await store.move("acc", "acc:0x1"), true);
  assert.equal((await store.get("acc:0x1", 1)).balance, 123);
  assert.equal(await store.move("acc", "acc:0x2"), false); // nothing left to move
  assert.notEqual((await store.get("acc:0x2", 1)).balance, 123);
});

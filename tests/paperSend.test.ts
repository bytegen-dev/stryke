import assert from "node:assert/strict";
import test from "node:test";
import { sendSignedPaperTx } from "../src/lib/paper/send.ts";
import { paperError } from "../src/lib/paper/messages.ts";

const noWait = async () => {};

/** Answers the send route with each reply in turn, and counts the calls. */
function fakeFetch(replies: object[]) {
  let calls = 0;
  globalThis.fetch = (async () => {
    const r = replies[Math.min(calls, replies.length - 1)];
    calls++;
    return new Response(JSON.stringify(r), { status: 200, headers: { "content-type": "application/json" } });
  }) as typeof fetch;
  return () => calls;
}

const notFound = { jsonrpc: "2.0", id: 1, error: { message: "Transaction simulation failed: Blockhash not found" } };
const sent = { jsonrpc: "2.0", id: 1, result: "SiG" };

test("a node behind on blockhashes: the same transaction is offered again until one takes it", async () => {
  const calls = fakeFetch([notFound, notFound, sent]);
  assert.equal(await sendSignedPaperTx(new Uint8Array(70), noWait), "SiG");
  assert.equal(calls(), 3);
});

test("still not found after a few tries: it stops and says so in plain words", async () => {
  const calls = fakeFetch([notFound]);
  await assert.rejects(sendSignedPaperTx(new Uint8Array(70), noWait), (e: Error) => {
    assert.equal(paperError(e), "The test network didn't take it in time. Try again.");
    return true;
  });
  assert.equal(calls(), 5);
});

test("any other failure is not tried again", async () => {
  const calls = fakeFetch([{ jsonrpc: "2.0", id: 1, error: { message: "custom program error: 0x1771", data: { logs: ["log"] } } }]);
  await assert.rejects(sendSignedPaperTx(new Uint8Array(70), noWait), /0x1771 log/);
  assert.equal(calls(), 1);
});

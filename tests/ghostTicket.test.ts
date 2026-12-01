import assert from "node:assert/strict";
import test from "node:test";
import { checkChallenge, createChallenge } from "../src/lib/auth/challenge.ts";
import { checkTicket, issueTicket, messageOf } from "../src/lib/ghost/ticket.ts";

const ADDRESS = "DRbHdA7pSSVGZ2PjcQ8dX9hP6uoYtNhoQe4sGsAQzfvP";
/** A transaction in wire form: two signature places (the fee payer's and the wallet's), then a message. */
const wire = (message: string, sigFill = 0) => Buffer.concat([Buffer.from([2]), Buffer.alloc(128, sigFill), Buffer.from(message)]).toString("base64");

test("a ticket is for the message of one transaction, whoever has signed it", () => {
  const unsigned = wire("transfer 1 to B");
  const ticket = issueTicket("secret", "acct", unsigned, 1000);
  assert.ok(ticket);
  // The wallet's signature fills its place; the message is the same.
  assert.equal(checkTicket("secret", "acct", wire("transfer 1 to B", 7), ticket, 1001), true);
});

test("a ticket is refused for another message, another account, another secret or after ten minutes", () => {
  const ticket = issueTicket("secret", "acct", wire("transfer 1 to B"), 1000) as string;
  assert.equal(checkTicket("secret", "acct", wire("transfer 1 to C"), ticket, 1001), false);
  assert.equal(checkTicket("secret", "other", wire("transfer 1 to B"), ticket, 1001), false);
  assert.equal(checkTicket("another", "acct", wire("transfer 1 to B"), ticket, 1001), false);
  assert.equal(checkTicket("secret", "acct", wire("transfer 1 to B"), ticket, 1000 + 601), false);
  assert.equal(checkTicket("secret", "acct", wire("transfer 1 to B"), "not-a-ticket", 1001), false);
});

test("something that is not a transaction has no message", () => {
  assert.equal(messageOf(""), null);
  assert.equal(messageOf(Buffer.from([200, 1, 2]).toString("base64")), null);
  assert.equal(issueTicket("secret", "acct", Buffer.from([1]).toString("base64"), 1000), null);
});

test("a message asking for a covered fee cannot be used to watch a wallet", () => {
  const { message } = createChallenge({ address: ADDRESS, domain: "example.com", secret: "s", now: 1000, purpose: "sponsor" });
  assert.equal(checkChallenge(message, { domain: "example.com", secret: "s", now: 1001, purpose: "sponsor" }).ok, true);
  assert.equal(checkChallenge(message, { domain: "example.com", secret: "s", now: 1001, purpose: "watch" }).ok, false);
  assert.equal(checkChallenge(message, { domain: "example.com", secret: "s", now: 1001, purpose: "signin" }).ok, false);
});

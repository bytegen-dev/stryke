import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Ties the second step of a covered transfer to the first. When a transfer is prepared (after the wallet has signed a message asking for it), the server gives back a ticket for
 * exactly that transaction; sending only works with a transaction that carries the same message, signed, and the ticket made for it. So the covered fee cannot be used for a
 * transfer nobody asked for.
 */

const TICKET_SECONDS = 600;

const mac = (secret: string, accountId: string, message: string, expiresAt: number) => createHmac("sha256", secret).update(`ghost-ticket|${accountId}|${expiresAt}|${message}`).digest("base64url");

/** The message part of a transaction in its wire form (base64): what is left once the signatures are taken off the front. Null when it is not one. */
export function messageOf(transactionBase64: string): string | null {
  const bytes = Buffer.from(transactionBase64, "base64");
  // The signature count is a compact number: one byte for fewer than 128.
  if (bytes.length < 2 || bytes[0] >= 128) return null;
  const start = 1 + bytes[0] * 64;
  return bytes.length > start ? bytes.subarray(start).toString("base64") : null;
}

/** A ticket for an unsigned transaction, good for ten minutes. */
export function issueTicket(secret: string, accountId: string, transactionBase64: string, now: number): string | null {
  const message = messageOf(transactionBase64);
  if (!message) return null;
  const expiresAt = now + TICKET_SECONDS;
  return `${expiresAt}.${mac(secret, accountId, message, expiresAt)}`;
}

/** Whether a ticket was made for this account and for the message of this (signed) transaction, and has not run out. */
export function checkTicket(secret: string, accountId: string, transactionBase64: string, ticket: string, now: number): boolean {
  const message = messageOf(transactionBase64);
  const [expires, given] = ticket.split(".");
  const expiresAt = Number(expires);
  if (!message || !given || !Number.isFinite(expiresAt) || expiresAt < now) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(mac(secret, accountId, message, expiresAt));
  return a.length === b.length && timingSafeEqual(a, b);
}

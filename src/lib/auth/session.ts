import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * A signed-in session as a signed cookie: the account and when it ends, with a keyed hash that only this server can make. There is nothing to look up, so it costs
 * nothing per request. The price is that a session cannot be cut short on its own: it ends on its date, or when the secret is changed (which signs everyone out).
 */

export const SESSION_COOKIE = "replay_session";
export const SESSION_SECONDS = 30 * 24 * 3600;

const sign = (secret: string, payload: string) => createHmac("sha256", secret).update(payload).digest("base64url");

export function createSession(accountId: string, secret: string, now: number, ttl = SESSION_SECONDS): { token: string; expiresAt: number } {
  const expiresAt = now + ttl;
  const payload = Buffer.from(JSON.stringify({ a: accountId, e: expiresAt })).toString("base64url");
  return { token: `${payload}.${sign(secret, payload)}`, expiresAt };
}

/** The account a session cookie belongs to, or null when it is missing, forged, altered or over. */
export function readSession(token: string | undefined | null, secret: string, now: number): { accountId: string; expiresAt: number } | null {
  if (!token) return null;
  const [payload, given, extra] = token.split(".");
  if (!payload || !given || extra !== undefined) return null;
  const want = sign(secret, payload);
  const a = Buffer.from(given);
  const b = Buffer.from(want);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try {
    const { a: accountId, e } = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { a?: unknown; e?: unknown };
    if (typeof accountId !== "string" || typeof e !== "number" || e < now) return null;
    return { accountId, expiresAt: e };
  } catch {
    return null;
  }
}

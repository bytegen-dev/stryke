import { randomBytes } from "node:crypto";

/**
 * The secret that signs sessions and sign-in messages: AUTH_SECRET, at least 32 characters. In production it has to be set. Locally, without it, a random one is made
 * for the life of the server (everyone is signed out when it restarts), and a warning says so.
 */
export function getAuthSecret(): string | null {
  const set = process.env.AUTH_SECRET;
  if (set && set.length >= 32) return set;
  if (process.env.NODE_ENV === "production") return null;
  const g = globalThis as { __replayDevSecret?: string };
  if (!g.__replayDevSecret) {
    g.__replayDevSecret = randomBytes(32).toString("hex");
    console.warn("auth: AUTH_SECRET is not set, so a temporary one is used and sign-ins end when the server restarts");
  }
  return g.__replayDevSecret;
}

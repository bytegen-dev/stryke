import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * The admin page is guarded by one password, ADMIN_PASSWORD (at least 12 characters), set in the environment. Signing in sets a signed, expiring cookie that only this
 * server can make. Not set up means nobody can sign in.
 */

export const ADMIN_COOKIE = "replay-cotrader-admin";
/** A sign-in lasts a day: this is a page for the person who runs the app, not a visitor's session. */
export const ADMIN_MAX_AGE = 24 * 60 * 60;
export const MIN_ADMIN_PASSWORD = 12;

const password = (env: Record<string, string | undefined> = process.env) => (env.ADMIN_PASSWORD ?? "").trim();
export const adminConfigured = (env: Record<string, string | undefined> = process.env): boolean => password(env).length >= MIN_ADMIN_PASSWORD;

/** Equal strings, compared without stopping at the first difference. */
export function same(a: string, b: string): boolean {
  const x = createHmac("sha256", "same").update(a).digest();
  const y = createHmac("sha256", "same").update(b).digest();
  return timingSafeEqual(x, y);
}

export const checkAdminPassword = (typed: unknown, env: Record<string, string | undefined> = process.env): boolean => adminConfigured(env) && typeof typed === "string" && same(typed, password(env));

const sign = (exp: number, env: Record<string, string | undefined>) => createHmac("sha256", password(env)).update(`replay-cotrader-admin:${exp}`).digest("hex");

/** A cookie value good for ADMIN_MAX_AGE seconds from `now`. */
export const adminToken = (now: number = Date.now(), env: Record<string, string | undefined> = process.env): string => {
  const exp = Math.floor(now / 1000) + ADMIN_MAX_AGE;
  return `${exp}.${sign(exp, env)}`;
};

function cookieValue(header: string | null, name: string): string | null {
  for (const part of (header ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=") || null;
  }
  return null;
}

/** Whether this request carries a valid, unexpired admin cookie. */
export function isAdmin(request: Request, now: number = Date.now(), env: Record<string, string | undefined> = process.env): boolean {
  if (!adminConfigured(env)) return false;
  const v = cookieValue(request.headers.get("cookie"), ADMIN_COOKIE);
  if (!v) return false;
  const [expText, sig] = v.split(".");
  const exp = Number(expText);
  return Number.isInteger(exp) && exp > now / 1000 && !!sig && same(sig, sign(exp, env));
}

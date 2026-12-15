import { createHmac, timingSafeEqual } from "node:crypto";
import { isSolanaAddress } from "../base58.ts";

/**
 * The admin page is guarded in two steps. First the password, ADMIN_PASSWORD (at least 12 characters): it only earns a short "password done" cookie. Then the admin
 * wallet, ADMIN_WALLET (a Solana address): it must sign a message this server issued, and only that earns the sign-in cookie. Both cookies are signed and expiring, and
 * only this server can make them. Either one missing means nobody can sign in.
 */

export const ADMIN_COOKIE = "replay-cotrader-admin";
/** A sign-in lasts a day: this is a page for the person who runs the app, not a visitor's session. */
export const ADMIN_MAX_AGE = 24 * 60 * 60;
export const MIN_ADMIN_PASSWORD = 12;
/** The cookie of someone who has given the password and still has to sign with the admin wallet. */
export const ADMIN_PENDING_COOKIE = "replay-cotrader-admin-pw";
export const PENDING_MAX_AGE = 10 * 60;

const password = (env: Record<string, string | undefined> = process.env) => (env.ADMIN_PASSWORD ?? "").trim();
/** The one wallet that may sign in to the admin page, or an empty string when ADMIN_WALLET is not a Solana address. */
export const adminWallet = (env: Record<string, string | undefined> = process.env): string => {
  const w = (env.ADMIN_WALLET ?? "").trim();
  return isSolanaAddress(w) ? w : "";
};
export const adminConfigured = (env: Record<string, string | undefined> = process.env): boolean => password(env).length >= MIN_ADMIN_PASSWORD && adminWallet(env) !== "";

/** Equal strings, compared without stopping at the first difference. */
export function same(a: string, b: string): boolean {
  const x = createHmac("sha256", "same").update(a).digest();
  const y = createHmac("sha256", "same").update(b).digest();
  return timingSafeEqual(x, y);
}

export const checkAdminPassword = (typed: unknown, env: Record<string, string | undefined> = process.env): boolean => adminConfigured(env) && typeof typed === "string" && same(typed, password(env));

type Kind = "admin" | "password";
const sign = (kind: Kind, exp: number, env: Record<string, string | undefined>) => createHmac("sha256", `${password(env)}|${adminWallet(env)}`).update(`replay-cotrader-admin:${kind}:${exp}`).digest("hex");

const tokenFor = (kind: Kind, maxAge: number, now: number, env: Record<string, string | undefined>): string => {
  const exp = Math.floor(now / 1000) + maxAge;
  return `${exp}.${sign(kind, exp, env)}`;
};

/** A sign-in cookie value good for ADMIN_MAX_AGE seconds from `now`: given only once the admin wallet has signed. */
export const adminToken = (now: number = Date.now(), env: Record<string, string | undefined> = process.env): string => tokenFor("admin", ADMIN_MAX_AGE, now, env);
/** A "password done" cookie value, good for PENDING_MAX_AGE seconds: it only lets the admin wallet be asked to sign. */
export const passwordToken = (now: number = Date.now(), env: Record<string, string | undefined> = process.env): string => tokenFor("password", PENDING_MAX_AGE, now, env);

function cookieValue(header: string | null, name: string): string | null {
  for (const part of (header ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=") || null;
  }
  return null;
}

function hasCookie(kind: Kind, name: string, request: Request, now: number, env: Record<string, string | undefined>): boolean {
  if (!adminConfigured(env)) return false;
  const v = cookieValue(request.headers.get("cookie"), name);
  if (!v) return false;
  const [expText, sig] = v.split(".");
  const exp = Number(expText);
  return Number.isInteger(exp) && exp > now / 1000 && !!sig && same(sig, sign(kind, exp, env));
}

/** Whether this request carries a valid, unexpired admin sign-in cookie (password and admin wallet both done). */
export const isAdmin = (request: Request, now: number = Date.now(), env: Record<string, string | undefined> = process.env): boolean => hasCookie("admin", ADMIN_COOKIE, request, now, env);
/** Whether this request has given the password lately and may now be asked to sign with the admin wallet. */
export const passwordDone = (request: Request, now: number = Date.now(), env: Record<string, string | undefined> = process.env): boolean => hasCookie("password", ADMIN_PENDING_COOKIE, request, now, env);

/** Whether every fan favorite is open to this person: the admin opened them to the account, they are signed in to the admin page, or their wallet is the admin wallet. */
export const opensAllFavorites = (request: Request, account: { wallet: string; allFavorites?: boolean }, env: Record<string, string | undefined> = process.env): boolean =>
  account.allFavorites === true || isAdmin(request, Date.now(), env) || (adminWallet(env) !== "" && account.wallet === adminWallet(env));

import { readSession, SESSION_COOKIE, SESSION_SECONDS } from "../auth/session.ts";
import { getAuthSecret } from "../auth/secret.ts";
import type { Account } from "../accounts/store.ts";
import { getStores } from "./stores.ts";

/** The site's own address as the wallet will show it in the message: NEXT_PUBLIC_SITE_URL's host when set, otherwise the host the request came to. */
export function siteDomain(request: Request): string {
  const configured = process.env.NEXT_PUBLIC_SITE_URL;
  if (configured) {
    try {
      return new URL(configured).host;
    } catch {
      /* not a URL: fall through to the request's host */
    }
  }
  return request.headers.get("host") ?? "localhost";
}

function cookieOf(request: Request, name: string): string | null {
  for (const part of (request.headers.get("cookie") ?? "").split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === name) return v.join("=") || null;
  }
  return null;
}

/**
 * Whether a session cookie still holds: signed by this server and not over. It looks nothing up, so a page can ask before its first HTML and draw the sign-in
 * screen, not the dashboard's skeleton, for a visitor whose old cookie has run out.
 */
export function hasLiveSession(token: string | undefined): boolean {
  const secret = getAuthSecret();
  return secret !== null && secret !== undefined && readSession(token, secret, Math.floor(Date.now() / 1000)) !== null;
}

/** The signed-in account for a request, or null. */
export async function accountFor(request: Request): Promise<Account | null> {
  const secret = getAuthSecret();
  if (!secret) return null;
  const session = readSession(cookieOf(request, SESSION_COOKIE), secret, Math.floor(Date.now() / 1000));
  return session ? getStores().accounts.get(session.accountId) : null;
}

/** The Set-Cookie header that signs a session in (or, with no token, signs it out). HttpOnly so no script can read it; Secure on the real site. */
export function sessionCookie(token: string | null): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE}=${token ?? ""}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${token ? SESSION_SECONDS : 0}${secure}`;
}

/** The caller's address for rate limits, as sent by the host in front of the app. */
export function callerIp(request: Request): string {
  return request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || request.headers.get("x-real-ip") || "unknown";
}

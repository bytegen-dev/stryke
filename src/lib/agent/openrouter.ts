/** Shared by the two steps of connecting a person's OpenRouter account (see the routes under api/agent/provider/openrouter). */

/** The short-lived cookie that holds the one-time secret between leaving for OpenRouter and coming back. */
export const PKCE_COOKIE = "replay_or_pkce";
export const PKCE_PATH = "/api/agent/provider/openrouter";

/** The site's own address, which OpenRouter sends the person back to. */
export const siteBase = (request: Request): string => (process.env.NEXT_PUBLIC_SITE_URL ?? new URL(request.url).origin).replace(/\/+$/, "");
export const callbackUrl = (request: Request): string => `${siteBase(request)}${PKCE_PATH}/callback`;

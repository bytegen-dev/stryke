import { PrivyClient } from "@privy-io/node";

/**
 * THE PRIVY TRUST BOUNDARY. Server-only. (The same boundary Merrymen draws; their reasons apply here unchanged.)
 *
 * A browser sends an access token. Who is signing in hangs on the DID inside it, so the DID is only ever read from a token this file has VERIFIED: an account id, a
 * wallet or a DID in a request body is decoration and never becomes an identity.
 *
 * TWO CLAIMS ARE CHECKED, not one. The signature must be Privy's, and the audience must be OUR app id: checking only the signature would accept a token minted
 * for any other Privy application (they are signed by the same issuer), logging its holder into ours.
 *
 * PRIVY_APP_SECRET is read here and nowhere else, and is never sent to the browser.
 *
 *   NEXT_PUBLIC_PRIVY_APP_ID   the app's public id (also read by the browser)
 *   PRIVY_APP_SECRET           the app's secret
 *   PRIVY_VERIFICATION_KEY     optional: Privy's public key for this app, so tokens are checked offline instead of fetching the key at login
 */

export interface PrivyIdentity {
  /** The canonical identity: "did:privy:...", opaque, case-preserved. */
  did: string;
  expiresAt: number;
}

export type PrivyVerdict = { ok: true; identity: PrivyIdentity } | { ok: false; why: string };

/** Claims as @privy-io/node returns them: snake_case (the older server-auth package used camelCase, and reading the wrong shape gives `undefined`, not an error). */
export interface PrivyClaims {
  user_id?: unknown;
  app_id?: unknown;
  expiration?: unknown;
}

export const privyAppId = (): string => (process.env.NEXT_PUBLIC_PRIVY_APP_ID ?? "").trim();

/** Whether Privy login is set up on this server. Without both values every Privy login is refused; none is ever accepted unverified. */
export const privyConfigured = (): boolean => privyAppId() !== "" && (process.env.PRIVY_APP_SECRET ?? "").trim() !== "";

let cached: PrivyClient | null = null;
function client(): PrivyClient {
  if (cached) return cached;
  const appSecret = (process.env.PRIVY_APP_SECRET ?? "").trim();
  const key = normalizeVerificationKey(process.env.PRIVY_VERIFICATION_KEY);
  return (cached = new PrivyClient({ appId: privyAppId(), appSecret, ...(key ? { jwtVerificationKey: key } : {}) }));
}

/**
 * The verification key as the SDK wants it: a PEM public key. It is accepted as pasted from the dashboard (with its BEGIN and END lines), on one line with "\n"
 * written out, or as the bare base64 body alone; an empty value means "not set".
 */
export function normalizeVerificationKey(raw: string | undefined): string | undefined {
  const text = (raw ?? "").trim().replace(/^["']|["']$/g, "").replace(/\\n/g, "\n");
  if (!text) return undefined;
  if (text.includes("BEGIN")) return text;
  const body = text.replace(/\s+/g, "");
  return `-----BEGIN PUBLIC KEY-----\n${body.match(/.{1,64}/g)!.join("\n")}\n-----END PUBLIC KEY-----`;
}

/** Checks a Privy access token with Privy's SDK. Throws for a bad token. (Replaced in tests.) */
async function verifyWithPrivy(token: string): Promise<PrivyClaims> {
  return (await client().utils().auth().verifyAccessToken(token)) as PrivyClaims;
}

/**
 * Verifies an access token and returns the identity it carries. NEVER throws for a bad token: an expired, forged, malformed or foreign-app token is a typed refusal,
 * so the caller's answer (401) is the same for all four and an exception cannot tempt a catch-all that hides a broken verifier.
 */
export async function verifyPrivyToken(
  token: string | null | undefined,
  deps: { verify?: (token: string) => Promise<PrivyClaims>; appId?: string; configured?: boolean; now?: () => number } = {},
): Promise<PrivyVerdict> {
  const t = (token ?? "").trim();
  if (!t) return { ok: false, why: "no privy access token" };
  if (!(deps.configured ?? privyConfigured())) return { ok: false, why: "privy login is not configured on this server" };
  const appId = deps.appId ?? privyAppId();
  let claims: PrivyClaims;
  try {
    claims = await (deps.verify ?? verifyWithPrivy)(t);
  } catch (e) {
    return { ok: false, why: `privy token rejected: ${e instanceof Error ? e.message : "unverifiable"}` };
  }
  const did = typeof claims.user_id === "string" ? claims.user_id.trim() : "";
  // A token that verifies but carries no subject is not an identity: the alternative is a session for "".
  if (!did) return { ok: false, why: "privy token carries no user id" };
  // Belt and braces on the audience: the SDK checks it, and a version that stopped would silently accept another app's tokens.
  if (typeof claims.app_id === "string" && claims.app_id !== appId) return { ok: false, why: "privy token was issued for a different application" };
  const expiration = Number(claims.expiration);
  if (Number.isFinite(expiration) && expiration * 1000 <= (deps.now ?? Date.now)()) return { ok: false, why: "privy token has expired" };
  return { ok: true, identity: { did, expiresAt: Number.isFinite(expiration) ? expiration : 0 } };
}

/** The bearer token on a request, from the header Privy's client sets. */
export function privyTokenOf(req: Request): string | null {
  const m = /^Bearer\s+(.+)$/i.exec((req.headers.get("authorization") ?? "").trim());
  return m ? m[1].trim() : null;
}

/**
 * Deletes a Privy user (the login, with its embedded wallet record) by its DID, for an account being deleted. `gone` also covers a user Privy no longer has (404), so asking twice
 * is fine; anything else is `failed`, and the caller keeps the account so the person can try again. `remove` is replaced in tests.
 */
export async function deletePrivyUser(did: string, remove: (did: string) => Promise<void> = async (id) => void (await client().users().delete(id))): Promise<"deleted" | "gone" | "failed"> {
  try {
    await remove(did);
    return "deleted";
  } catch (e) {
    return (e as { status?: unknown })?.status === 404 ? "gone" : "failed";
  }
}

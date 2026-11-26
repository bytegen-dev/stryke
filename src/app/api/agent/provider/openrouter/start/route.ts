import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { callbackUrl, PKCE_COOKIE, PKCE_PATH } from "@/lib/agent/openrouter.ts";
import { secretFromEnv } from "@/lib/agent/secret.ts";
import { accountFor } from "@/lib/server/auth.ts";

const NO_STORE = { "cache-control": "no-store" };
/**
 * Starts connecting the person's own OpenRouter account (OAuth with PKCE): makes a one-time secret, keeps it in a short-lived cookie that only this browser sends back,
 * and returns the OpenRouter page to send them to. There they sign in or sign up and approve; nothing of theirs passes through here but the key we are handed at the end.
 */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  if (!secretFromEnv()) return NextResponse.json({ error: "Using your own account isn't available right now." }, { status: 503, headers: NO_STORE });
  const verifier = randomBytes(48).toString("base64url");
  const challenge = createHash("sha256").update(verifier).digest("base64url");
  const url = `https://openrouter.ai/auth?${new URLSearchParams({ callback_url: callbackUrl(request), code_challenge: challenge, code_challenge_method: "S256" })}`;
  const res = NextResponse.json({ url }, { headers: NO_STORE });
  res.cookies.set(PKCE_COOKIE, verifier, { httpOnly: true, sameSite: "lax", secure: request.url.startsWith("https:"), maxAge: 600, path: PKCE_PATH });
  return res;
}

import { NextResponse } from "next/server";
import { PKCE_COOKIE, PKCE_PATH, siteBase } from "@/lib/agent/openrouter.ts";
import { OPENROUTER_URL, RECOMMENDED_MODEL } from "@/lib/agent/provider.ts";
import { seal, secretFromEnv } from "@/lib/agent/secret.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { getStores } from "@/lib/server/stores.ts";

/**
 * Where OpenRouter sends the person back with a one-time code. The code is worth nothing without the secret in the cookie from the start of this connection, so it is
 * exchanged for their key here, the key is sealed and kept, and they land back on the Agents screen. A person already signed in is required, so a code cannot be
 * handed to someone else's account.
 */
export async function GET(request: Request) {
  const base = siteBase(request);
  const back = (result: "connected" | "failed") => {
    const res = NextResponse.redirect(new URL(`/agents?connect=${result}`, base));
    res.cookies.set(PKCE_COOKIE, "", { maxAge: 0, path: PKCE_PATH });
    return res;
  };
  const account = await accountFor(request);
  const secret = secretFromEnv();
  const code = new URL(request.url).searchParams.get("code");
  const verifier = new RegExp(`(?:^|;\\s*)${PKCE_COOKIE}=([^;]+)`).exec(request.headers.get("cookie") ?? "")?.[1];
  if (!account || !secret || !code || !verifier) return back("failed");

  try {
    const res = await fetch(`${OPENROUTER_URL}/auth/keys`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code, code_verifier: verifier, code_challenge_method: "S256" }), signal: AbortSignal.timeout(15_000) });
    const key = res.ok ? ((await res.json().catch(() => null)) as { key?: unknown } | null)?.key : null;
    if (typeof key !== "string" || key.length < 8) return back("failed");
    const { agent } = getStores();
    const existing = await agent.getProvider(account.id);
    await agent.setProvider(account.id, { kind: "openrouter", keyEnc: seal(key, secret), baseUrl: OPENROUTER_URL, model: existing?.kind === "openrouter" ? existing.model : RECOMMENDED_MODEL });
    return back("connected");
  } catch {
    return back("failed");
  }
}

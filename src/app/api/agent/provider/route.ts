import { NextResponse } from "next/server";
import { cleanBaseUrl, resolvesPublic } from "@/lib/agent/endpoint.ts";
import { OPENROUTER_URL } from "@/lib/agent/provider.ts";
import { seal, secretFromEnv } from "@/lib/agent/secret.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { getStores } from "@/lib/server/stores.ts";

const NO_STORE = { "cache-control": "no-store" };
const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: NO_STORE });

/**
 * Saves the person's own model account: `PUT { "apiKey": "...", "baseUrl": "https://...", "model": "..." }`. The key may be left out to change only the address or the model
 * of an account that is already connected. The key is sealed before it is stored and never sent back. 400 for anything not acceptable, 503 when keys cannot be kept here.
 */
export async function PUT(request: Request) {
  const account = await accountFor(request);
  if (!account) return fail("Connect your wallet first.", 401);
  const secret = secretFromEnv();
  if (!secret) return fail("Using your own account isn't available right now.", 503);
  const body = (await request.json().catch(() => null)) as { apiKey?: unknown; baseUrl?: unknown; model?: unknown } | null;
  if (!body || typeof body !== "object") return fail("Send the key, address and model.", 400);

  const baseUrl = cleanBaseUrl(body.baseUrl);
  if (!baseUrl) return fail("Use the https address of your provider, for example https://openrouter.ai/api/v1.", 400);
  if (!(await resolvesPublic(new URL(baseUrl).hostname))) return fail("That address can't be reached. Check it and try again.", 400);
  const model = typeof body.model === "string" ? body.model.trim().slice(0, 120) : "";
  if (!model || /\s/.test(model)) return fail("Enter the model's name, for example nvidia/nemotron-3-ultra-550b-a55b:free.", 400);

  const { agent } = getStores();
  const existing = await agent.getProvider(account.id);
  const key = typeof body.apiKey === "string" ? body.apiKey.trim() : "";
  if (key && (key.length < 8 || key.length > 400 || /\s/.test(key))) return fail("That doesn't look like a key. Copy it again from your provider.", 400);
  if (!key && !existing) return fail("Paste your provider's key.", 400);
  const kind = new URL(baseUrl).hostname === new URL(OPENROUTER_URL).hostname ? "openrouter" : "custom";
  await agent.setProvider(account.id, { kind, keyEnc: key ? seal(key, secret) : existing!.keyEnc, baseUrl, model });
  return NextResponse.json({ provider: { kind, baseUrl, model } }, { headers: NO_STORE });
}

/** Forgets the person's own model account, so the chat goes back to the shared one. */
export async function DELETE(request: Request) {
  const account = await accountFor(request);
  if (!account) return fail("Connect your wallet first.", 401);
  await getStores().agent.removeProvider(account.id);
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}

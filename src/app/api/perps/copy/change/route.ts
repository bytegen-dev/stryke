import { NextResponse } from "next/server";
import { changeTypedData, describeChange, parseChange, signerOf } from "@/lib/copy/change.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { signatureAllows } from "@/lib/copy/signature.ts";
import { applyChange } from "@/lib/server/copyChange.ts";
import { getStores } from "@/lib/server/stores.ts";

const NO_STORE = { "cache-control": "no-store" };

/**
 * A change to copy trading that a CoTrader suggested (follow a trader, stop a copy, or change whether it asks first and its notifications), made only once the person agrees.
 *
 *   POST { change, step: "start" }                          ->   { details, wallet, typedData, nonce }   what the person is shown, and, for a copy that trades a wallet of theirs, what that wallet signs
 *   POST { change, step: "apply", nonce?, signature? }      ->   { ok: true }                            made; a live copy needs the wallet's signature of exactly what "start" answered
 *
 * 400 not a valid change, 401 not signed in or a signature that isn't the wallet's, 404/409 the copy isn't there or already is, 429 too many.
 */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  const limit = await hitRateLimit(`copy-change:${account.id}`, 30, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: NO_STORE });
  const body = (await request.json().catch(() => null)) as { change?: unknown; step?: unknown; nonce?: unknown; signature?: unknown } | null;
  const parsed = parseChange(body?.change, await getStores().copy.listSubs(account.id));
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400, headers: NO_STORE });
  const { change, sub } = parsed;
  const wallet = signerOf(change, sub);

  if (body?.step === "start") {
    const nonce = Date.now();
    return NextResponse.json({ details: describeChange(change, sub), wallet, ...(wallet ? { typedData: changeTypedData(change, sub, nonce), nonce } : {}) }, { headers: NO_STORE });
  }
  if (body?.step !== "apply") return NextResponse.json({ error: "Say which step." }, { status: 400, headers: NO_STORE });
  if (!(await signatureAllows(change, sub, body.nonce, body.signature))) return NextResponse.json({ error: "That isn't this wallet's signature, or it is too old. Review it again." }, { status: 401, headers: NO_STORE });
  const done = await applyChange(account.id, change);
  if (!done.ok) return NextResponse.json({ error: done.error }, { status: done.status, headers: NO_STORE });
  return NextResponse.json({ ok: true }, { headers: NO_STORE });
}

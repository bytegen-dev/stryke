import { NextResponse } from "next/server";
import { cleanProfile, nameTaken } from "@/lib/agent/profile.ts";
import { lockedLogo, TEMPLATE_LOGO } from "@/lib/agent/templates.ts";
import { opensAllFavorites } from "@/lib/server/adminAuth.ts";
import { isDuplicate } from "@/lib/db/query.ts";
import { handOverDefault } from "@/lib/agent/sleep.ts";
import { holdsMoney } from "@/lib/server/agentWallet.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { getStores } from "@/lib/server/stores.ts";

const NO_STORE = { "cache-control": "no-store" };
const NOT_FOUND = { error: "That CoTrader wasn't found." };

/** Saves a CoTrader's profile. `PUT { "name", "tone", "personality", "logo", "model" }`; the saved CoTrader comes back, with `newDefault` when putting it to sleep moved the default to another. 404 when the account has none with that id. */
export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Send the name, tone, notes and picture." }, { status: 400, headers: NO_STORE });
  const store = getStores().agent;
  const id = (await params).id;
  const mine = await store.list(account.id);
  // A fan favorite stays one: whatever is sent, it keeps its picture, and with it its name and manner.
  const logo = mine.find((a) => a.id === id)?.logo;
  const asked = cleanProfile(logo && TEMPLATE_LOGO.test(logo) ? { ...body, logo } : body);
  // A locked favorite it already has stays; taking one on is the admin's alone.
  const profile = asked.logo !== logo && lockedLogo(asked.logo) && !opensAllFavorites(request, account) ? cleanProfile({ ...body, logo: "" }) : asked;
  const taken = () => NextResponse.json({ error: "A CoTrader with that name already exists. Choose another name." }, { status: 409, headers: NO_STORE });
  if (nameTaken(mine, profile.name, id)) return taken();
  const saved = await store.update(account.id, id, profile).catch((e: unknown) => {
    if (isDuplicate(e)) return "taken" as const;
    throw e;
  });
  if (saved === "taken") return taken();
  if (!saved) return NextResponse.json(NOT_FOUND, { status: 404, headers: NO_STORE });
  // Putting the default to sleep passes the default on, and the answer says to whom so the page can tell the person.
  const newDefault = await handOverDefault(store, account.id, saved);
  return NextResponse.json({ agent: saved, newDefault: newDefault ? { id: newDefault.id, name: newDefault.name } : null }, { headers: NO_STORE });
}

/** Deletes a CoTrader for good. 404 when the account has none with that id. */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const { id } = await params;
  // Money in the CoTrader's wallet would be left with nothing to take it out with.
  const holds = await holdsMoney(account.id, id).catch(() => null);
  if (holds === null) return NextResponse.json({ error: "Its wallet couldn't be checked. Try again in a moment." }, { status: 409, headers: NO_STORE });
  if (holds) return NextResponse.json({ error: "Its wallet still holds money. Withdraw it first." }, { status: 409, headers: NO_STORE });
  const removed = await getStores().agent.remove(account.id, id);
  return removed ? NextResponse.json({ ok: true }, { headers: NO_STORE }) : NextResponse.json(NOT_FOUND, { status: 404, headers: NO_STORE });
}

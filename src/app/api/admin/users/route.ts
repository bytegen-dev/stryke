import { NextResponse } from "next/server";
import { isAdmin } from "@/lib/server/adminAuth.ts";
import { getStores } from "@/lib/server/stores.ts";

const NO_STORE = { "cache-control": "no-store" };
const NOT_SIGNED_IN = () => NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });

/** The app's users for the admin page: `GET ?q=` searches by wallet or name. */
export async function GET(request: Request) {
  if (!isAdmin(request)) return NOT_SIGNED_IN();
  const q = (new URL(request.url).searchParams.get("q") ?? "").trim().slice(0, 100);
  return NextResponse.json({ users: await getStores().accounts.listUsers(q) }, { headers: NO_STORE });
}

/** Opens every fan favorite to a user, or closes them: `PUT { "id": "acct_...", "allFavorites": true }`. */
export async function PUT(request: Request) {
  if (!isAdmin(request)) return NOT_SIGNED_IN();
  const body = (await request.json().catch(() => null)) as { id?: unknown; allFavorites?: unknown } | null;
  if (typeof body?.id !== "string" || typeof body.allFavorites !== "boolean") return NextResponse.json({ error: "Send the user and on or off." }, { status: 400, headers: NO_STORE });
  const found = await getStores().accounts.setAllFavorites(body.id, body.allFavorites);
  return found ? NextResponse.json({ ok: true }, { headers: NO_STORE }) : NextResponse.json({ error: "That user wasn't found." }, { status: 404, headers: NO_STORE });
}

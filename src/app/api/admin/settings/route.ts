import { NextResponse } from "next/server";
import { secretFromEnv } from "@/lib/agent/secret.ts";
import { removeSetting, saveSetting, settingStatuses } from "@/lib/server/appSettings.ts";
import { isAdmin } from "@/lib/server/adminAuth.ts";

const NO_STORE = { "cache-control": "no-store" };
const NOT_SIGNED_IN = () => NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });

/** The settings the admin page can change, where each one's value comes from, and a preview of it (a key only by its last four characters). */
export async function GET(request: Request) {
  if (!isAdmin(request)) return NOT_SIGNED_IN();
  return NextResponse.json({ settings: await settingStatuses(), canSave: secretFromEnv() !== null }, { headers: NO_STORE });
}

/** Saves one setting: `PUT { "name": "AGENT_API_KEY", "value": "..." }`. */
export async function PUT(request: Request) {
  if (!isAdmin(request)) return NOT_SIGNED_IN();
  const body = (await request.json().catch(() => null)) as { name?: unknown; value?: unknown } | null;
  if (typeof body?.name !== "string") return NextResponse.json({ error: "Send the name of the setting." }, { status: 400, headers: NO_STORE });
  const error = await saveSetting(body.name, body.value);
  if (error) return NextResponse.json({ error }, { status: 400, headers: NO_STORE });
  return NextResponse.json({ settings: await settingStatuses() }, { headers: NO_STORE });
}

/** Removes a saved setting, so the environment's value (if any) is used again: `DELETE { "name": "AGENT_API_KEY" }`. */
export async function DELETE(request: Request) {
  if (!isAdmin(request)) return NOT_SIGNED_IN();
  const body = (await request.json().catch(() => null)) as { name?: unknown } | null;
  if (typeof body?.name !== "string" || !(await removeSetting(body.name))) return NextResponse.json({ error: "That setting wasn't saved." }, { status: 404, headers: NO_STORE });
  return NextResponse.json({ settings: await settingStatuses() }, { headers: NO_STORE });
}

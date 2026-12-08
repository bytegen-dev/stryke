import { NextResponse } from "next/server";
import { CADET_PROFILE, cleanProfile, nameTaken } from "@/lib/agent/profile.ts";
import { configEnv } from "@/lib/server/appSettings.ts";
import { providerFromEnv } from "@/lib/agent/provider.ts";
import { secretFromEnv } from "@/lib/agent/secret.ts";
import { DAILY_MESSAGES, dayOf, MAX_AGENTS } from "@/lib/agent/store.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { getStores } from "@/lib/server/stores.ts";

const NO_STORE = { "cache-control": "no-store" };
const today = () => dayOf(Math.floor(Date.now() / 1000));

/** The account's CoTraders (oldest first), how many shared messages are left today, and the model account they have connected, if any (`provider`, without its key). `available` is false when there is neither their own account nor a shared key. `canConnect` says whether connecting one is possible here. */
export async function GET(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const { agent } = getStores();
  const own = await agent.getProvider(account.id);
  // Everyone starts with Cadet; it stays the default until they make a CoTrader of their own.
  let agents = await agent.list(account.id);
  if (agents.length === 0) agents = (await agent.create(account.id, CADET_PROFILE).catch(() => null)) ? await agent.list(account.id) : agents;
  // The key itself never leaves the server: only what kind of account it is, where it points and which model it asks for.
  return NextResponse.json(
    {
      agents,
      left: await agent.left(account.id, today(), DAILY_MESSAGES),
      limit: DAILY_MESSAGES,
      max: MAX_AGENTS,
      available: own !== null || providerFromEnv(await configEnv()) !== null,
      provider: own ? { kind: own.kind, baseUrl: own.baseUrl, model: own.model } : null,
      canConnect: secretFromEnv() !== null,
    },
    { headers: NO_STORE },
  );
}

/** Makes a CoTrader. `POST { "name": "...", "tone": "calm", "personality": "...", "logo": "seed:...", "model": "..." }` (`model` is optional: empty means the account's own chat connection decides). What is not valid is replaced by the default; the new CoTrader comes back (201). 409 when the account has the most it may. */
export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") return NextResponse.json({ error: "Send the name, tone, notes and picture." }, { status: 400, headers: NO_STORE });
  const profile = cleanProfile(body);
  if (nameTaken(await getStores().agent.list(account.id), profile.name)) return NextResponse.json({ error: "A CoTrader with that name already exists. Choose another name." }, { status: 409, headers: NO_STORE });
  const created = await getStores().agent.create(account.id, profile);
  if (!created) return NextResponse.json({ error: `You can have up to ${MAX_AGENTS} CoTraders. Delete one to make another.` }, { status: 409, headers: NO_STORE });
  return NextResponse.json({ agent: created }, { status: 201, headers: NO_STORE });
}

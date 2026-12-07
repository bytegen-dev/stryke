import { NextResponse } from "next/server";
import { parseSettings } from "@/lib/perps/copy.ts";
import { byName, getMarkets } from "@/lib/perps/markets.ts";
import { viewAccount } from "@/lib/perps/paper.ts";
import { isEvmAddress } from "@/lib/perps/signed.ts";
import { hitRateLimit } from "@/lib/rateLimit.ts";
import { accountFor } from "@/lib/server/auth.ts";
import { loadDemo } from "@/lib/server/copyWorker.ts";
import { tradingKeyFor } from "@/lib/server/livePerps.ts";
import { getStores } from "@/lib/server/stores.ts";

const NO_STORE = { "cache-control": "no-store" };
const MAX_SUBS = 10;

/**
 * Copy trading. A copy follows one Hyperliquid account and trades like it for the signed-in person, on the server, with the app closed.
 *
 *   GET             ->   { subs, events, demo }   the person's copies, what they did lately, and the practice account their demo copies trade
 *   POST { mode: "live"|"demo", lead, leadName?, wallet? (live), confirm?, sizing, amount, leverage?, maxEntry?, skip? }   ->   { sub }
 *
 * A live copy trades the wallet through its approved trading key (which can trade but never withdraw). `confirm` asks the person before each copy instead of copying at once.
 */
export async function GET(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  const store = getStores().copy;
  const [subs, events, demo, markets] = await Promise.all([store.listSubs(account.id), store.listEvents(account.id, 50), loadDemo(store, account.id, Math.floor(Date.now() / 1000)), getMarkets().then(byName).catch(() => new Map())]);
  return NextResponse.json({ subs, events, demo: viewAccount(demo, markets) }, { headers: NO_STORE });
}

export async function POST(request: Request) {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Sign in first." }, { status: 401, headers: NO_STORE });
  const limit = await hitRateLimit(`copy-create:${account.id}`, 20, 60);
  if (!limit.ok) return NextResponse.json({ error: "Too many requests. Try again in a moment." }, { status: 429, headers: NO_STORE });
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  const lead = body?.lead;
  if (!isEvmAddress(lead)) return NextResponse.json({ error: "Choose a trader to copy." }, { status: 400, headers: NO_STORE });
  const mode = body?.mode === "demo" ? "demo" : body?.mode === "watch" ? "watch" : "live";
  const s = mode === "watch" ? ({ ok: true, value: { sizing: "ratio", amount: 0, leverage: 1, maxEntry: 0, skip: [] as string[] } } as const) : parseSettings(body);
  if (!s.ok) return NextResponse.json({ error: s.error }, { status: 400, headers: NO_STORE });
  let wallet = "";
  if (mode === "live") {
    if (!isEvmAddress(body?.wallet)) return NextResponse.json({ error: "Choose an EVM wallet." }, { status: 400, headers: NO_STORE });
    wallet = body.wallet.toLowerCase();
    if (wallet === lead.toLowerCase()) return NextResponse.json({ error: "That is your own wallet." }, { status: 400, headers: NO_STORE });
    if (!(await tradingKeyFor(account.id, wallet))) return NextResponse.json({ error: "Turn on trading for this wallet first." }, { status: 409, headers: NO_STORE });
  }
  const store = getStores().copy;
  const mine = await store.listSubs(account.id);
  if (mine.filter((x) => x.status === "active").length >= MAX_SUBS) return NextResponse.json({ error: `You can copy up to ${MAX_SUBS} traders at once.` }, { status: 400, headers: NO_STORE });
  if (mine.some((x) => x.status === "active" && x.mode === mode && x.wallet === wallet && x.lead === lead.toLowerCase())) return NextResponse.json({ error: "You already copy this trader." }, { status: 409, headers: NO_STORE });
  const sub = await store.addSub({ accountId: account.id, mode, wallet, lead: lead.toLowerCase(), leadName: typeof body?.leadName === "string" ? body.leadName.slice(0, 40) : "", settings: s.value, confirm: mode !== "watch" && body?.confirm === true, notify: body?.notify !== false, cursorMs: Date.now() });
  return NextResponse.json({ sub }, { status: 201, headers: NO_STORE });
}

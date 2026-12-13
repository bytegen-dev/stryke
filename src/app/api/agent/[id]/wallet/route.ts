import { NextResponse } from "next/server";
import { accountFor } from "@/lib/server/auth.ts";
import { getStores } from "@/lib/server/stores.ts";
import { agentWalletsOn, CEILING_DAY_USD, CEILING_ORDER_USD, createAgentWallet, holdingsOf, liveDeps, MIN_SOL, WalletError, withdraw } from "@/lib/server/agentWallet.ts";

const NO_STORE = { "cache-control": "no-store" };
const fail = (error: string, status: number) => NextResponse.json({ error }, { status, headers: NO_STORE });
const ok = (body: object) => NextResponse.json(body, { headers: NO_STORE });

export const maxDuration = 60;

type Params = { params: Promise<{ id: string }> };

/** The signed-in account and its CoTrader, or the refusal to answer with. */
async function mine(request: Request, params: Params["params"]) {
  const account = await accountFor(request);
  if (!account) return { refused: fail("Connect your wallet first.", 401) };
  const me = await getStores().agent.get(account.id, (await params).id);
  if (!me) return { refused: fail("That CoTrader wasn't found.", 404) };
  return { account, me };
}

async function answered(work: () => Promise<NextResponse>) {
  try {
    return await work();
  } catch (e) {
    if (e instanceof WalletError) return fail(e.message, 409);
    console.error("agent wallet:", e instanceof Error ? e.message : e);
    return fail("The wallet couldn't be reached. Try again in a moment.", 502);
  }
}

/** A CoTrader's own wallet: `{ available, wallet: null }` when it has none, else the wallet with what it holds, its recent activity and the person's own wallets (where it can be withdrawn to). */
export async function GET(request: Request, { params }: Params) {
  const found = await mine(request, params);
  if (found.refused) return found.refused;
  const { account, me } = found;
  if (!agentWalletsOn()) return ok({ available: false, wallet: null });
  return answered(async () => {
    const deps = liveDeps();
    const wallet = await deps.stores.agentWallets.get(account.id, me.id);
    if (!wallet) return ok({ available: true, wallet: null });
    const did = await deps.stores.accounts.didOf(account.id);
    const [holdings, trades, own] = await Promise.all([holdingsOf(wallet.address, deps), deps.stores.agentWallets.list(account.id, me.id, 20), did ? deps.ownWallets(did) : []]);
    const taken = new Set((await deps.stores.agentWallets.all(account.id)).map((w) => w.address));
    return ok({
      available: true,
      wallet: { address: wallet.address, maxOrderUsd: wallet.maxOrderUsd, maxDayUsd: wallet.maxDayUsd, stopped: wallet.stopped },
      holdings: { sol: holdings.sol, usdc: holdings.usdc, tokens: holdings.tokens.map(({ mint, amount }) => ({ mint, amount })) },
      trades,
      own: own.filter((a) => !taken.has(a)),
      minSol: MIN_SOL,
    });
  });
}

/** `{ "action": "create" }` makes the wallet; `{ "action": "withdraw", "asset": "usdc" | "sol", "to" }` sends it all back to one of the person's own wallets. */
export async function POST(request: Request, { params }: Params) {
  const found = await mine(request, params);
  if (found.refused) return found.refused;
  const { account, me } = found;
  if (!agentWalletsOn()) return fail("CoTrader wallets aren't set up here.", 503);
  const body = (await request.json().catch(() => null)) as { action?: unknown; asset?: unknown; to?: unknown } | null;
  return answered(async () => {
    if (body?.action === "create") return ok({ address: (await createAgentWallet(account.id, me.id)).address });
    if (body?.action === "withdraw" && (body.asset === "usdc" || body.asset === "sol") && typeof body.to === "string") return ok(await withdraw(account.id, me.id, body.asset, body.to));
    return fail("Nothing to do.", 400);
  });
}

/** Sets the limits or stops trading: `{ "maxOrderUsd", "maxDayUsd", "stopped" }`, any of them. Only the person can, from their own session: the chat has no way to. */
export async function PATCH(request: Request, { params }: Params) {
  const found = await mine(request, params);
  if (found.refused) return found.refused;
  const { account, me } = found;
  const body = (await request.json().catch(() => null)) as { maxOrderUsd?: unknown; maxDayUsd?: unknown; stopped?: unknown } | null;
  const wallet = await getStores().agentWallets.get(account.id, me.id);
  if (!wallet) return fail("This CoTrader has no wallet.", 404);
  const maxOrderUsd = body?.maxOrderUsd === undefined ? wallet.maxOrderUsd : Number(body.maxOrderUsd);
  const maxDayUsd = body?.maxDayUsd === undefined ? wallet.maxDayUsd : Number(body.maxDayUsd);
  if (!(maxOrderUsd >= 1 && maxOrderUsd <= CEILING_ORDER_USD)) return fail(`The limit for one buy is from $1 to $${CEILING_ORDER_USD}.`, 400);
  if (!(maxDayUsd >= maxOrderUsd && maxDayUsd <= CEILING_DAY_USD)) return fail(`The limit for a day is from the limit for one buy to $${CEILING_DAY_USD}.`, 400);
  await getStores().agentWallets.update(account.id, me.id, { maxOrderUsd, maxDayUsd, ...(typeof body?.stopped === "boolean" ? { stopped: body.stopped } : {}) });
  return ok({ ok: true });
}

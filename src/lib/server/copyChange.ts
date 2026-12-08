import type { CopyChange } from "@/lib/copy/change.ts";
import type { CopySub } from "@/lib/copy/store.ts";
import { getStores } from "@/lib/server/stores.ts";
import { tradingKeyFor } from "@/lib/server/livePerps.ts";

export const MAX_SUBS = 10;

type Follow = Extract<CopyChange, { action: "follow" }>;
export type Result<T = object> = ({ ok: true } & T) | { ok: false; status: number; error: string };

/** Follows one trader for the account, after the checks every way of following goes through: a live copy needs its wallet's trading key, and there is a limit on active copies. */
export async function followTrader(accountId: string, f: Follow): Promise<Result<{ sub: CopySub }>> {
  if (f.mode === "live") {
    if (f.wallet === f.lead) return { ok: false, status: 400, error: "That is your own wallet." };
    if (!(await tradingKeyFor(accountId, f.wallet))) return { ok: false, status: 409, error: "Turn on trading for this wallet first." };
  }
  const store = getStores().copy;
  const mine = await store.listSubs(accountId);
  if (mine.filter((x) => x.status === "active").length >= MAX_SUBS) return { ok: false, status: 400, error: `You can copy up to ${MAX_SUBS} traders at once.` };
  if (mine.some((x) => x.status === "active" && x.mode === f.mode && x.wallet === f.wallet && x.lead === f.lead)) return { ok: false, status: 409, error: "You already copy this trader." };
  const sub = await store.addSub({ accountId, mode: f.mode, wallet: f.wallet, lead: f.lead, leadName: f.leadName, settings: f.settings, confirm: f.mode === "live" ? f.confirm : f.mode === "demo", notify: f.notify, cursorMs: Date.now() });
  return { ok: true, sub };
}

/** Makes a change that was allowed: follows, stops or edits. Answers what became of it. */
export async function applyChange(accountId: string, change: CopyChange): Promise<Result<{ sub?: CopySub }>> {
  const store = getStores().copy;
  if (change.action === "follow") return followTrader(accountId, change);
  if (change.action === "stop") {
    const done = await store.stopSub(accountId, change.subId);
    return done ? { ok: true } : { ok: false, status: 404, error: "That copy wasn't found." };
  }
  if (change.confirm !== undefined && !(await store.setConfirm(accountId, change.subId, change.confirm))) return { ok: false, status: 404, error: "That copy wasn't found." };
  if (change.notify !== undefined && !(await store.setNotify(accountId, change.subId, change.notify))) return { ok: false, status: 404, error: "That copy wasn't found." };
  return { ok: true };
}

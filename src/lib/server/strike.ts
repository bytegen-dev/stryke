import { open, secretFromEnv } from "../agent/secret.ts";
import { signRequest } from "../strike/sign.ts";
import { getStores } from "./stores.ts";

export type StrikeNet = "mainnet" | "testnet";
/** The network a request names: Strike's testnet (the demo perps) or mainnet (live). Anything else is mainnet. */
export const netOf = (v: unknown): StrikeNet => (v === "testnet" ? "testnet" : "mainnet");
export const strikeBase = (net: StrikeNet) => (net === "testnet" ? "https://api-v2-testnet.strikefinance.org" : "https://api.strikefinance.org");

/** Where a person's Strike API wallet is kept: the trading-key store, under its own id so it never meets a Hyperliquid key. */
export const strikeKeyId = (accountId: string, net: StrikeNet = "mainnet") => (net === "testnet" ? `strike-testnet:${accountId}` : `strike:${accountId}`);

/** The most one order may be worth, in dollars of position size, so a mistake cannot be large. Set with STRIKE_MAX_ORDER_USD. */
export const maxStrikeOrderUsd = (): number => {
  const n = Number(process.env.STRIKE_MAX_ORDER_USD);
  return Number.isFinite(n) && n > 0 ? n : 500;
};

export type StrikeResult<T> = { ok: true; data: T } | { ok: false; status: number; error: string };

/** One signed call to Strike as the person whose API wallet is kept. Fails with a plain reason when there is no key, it is not registered yet, or Strike refuses. */
export async function strikeCall<T>(accountId: string, method: "GET" | "POST" | "DELETE", path: string, body?: unknown, opts: { allowUnregistered?: boolean; net?: StrikeNet } = {}): Promise<StrikeResult<T>> {
  const secret = secretFromEnv();
  if (!secret) return { ok: false, status: 503, error: "Strike trading isn't available right now." };
  const row = await getStores().tradingKeys.get(strikeKeyId(accountId, opts.net));
  if (!row) return { ok: false, status: 409, error: "Connect your Strike API wallet first." };
  if (!row.approved && !opts.allowUnregistered) return { ok: false, status: 409, error: "Register your API wallet on Strike, then check the connection." };
  const seed = open(row.sealed, secret);
  if (!seed) return { ok: false, status: 409, error: "Connect your Strike API wallet again." };
  const text = body === undefined ? "" : JSON.stringify(body);
  try {
    const res = await fetch(`${strikeBase(opts.net ?? "mainnet")}${path}`, { method, headers: { ...signRequest(seed, method, path, text), ...(text ? { "content-type": "application/json" } : {}) }, body: text || undefined, signal: AbortSignal.timeout(12_000) });
    const json = (await res.json().catch(() => null)) as (T & { message?: string; error?: string }) | null;
    if (!res.ok) return { ok: false, status: res.status === 401 ? 409 : res.status >= 500 ? 502 : 400, error: res.status === 401 ? "Strike doesn't accept this API wallet. Register it again." : json?.message ?? json?.error ?? "Strike refused that." };
    return { ok: true, data: json as T };
  } catch {
    return { ok: false, status: 502, error: "Strike can't be reached right now. Try again in a moment." };
  }
}

/** A person's Strike account on one network as the CoTrader's checks see it: whether a key is connected, the open markets with their price and top leverage, and open positions. */
export async function readStrikeState(accountId: string, net: StrikeNet): Promise<import("../agent/strikeProposal.ts").StrikeState> {
  const base = strikeBase(net);
  const row = await getStores().tradingKeys.get(strikeKeyId(accountId, net));
  const ready = row?.approved === true;
  const [info, marks, pos, acc] = await Promise.all([
    fetch(`${base}/v2/markets`, { signal: AbortSignal.timeout(10_000) }).then((r) => r.json()).catch(() => null) as Promise<{ markets?: Record<string, { status?: string; margin_tiers?: { max_leverage: number }[] }> } | null>,
    fetch(`${base}/price/v2/markPrice`, { signal: AbortSignal.timeout(10_000) }).then((r) => r.json()).catch(() => null) as Promise<{ s: string; p: string }[] | null>,
    ready ? strikeCall<{ positions?: { symbol: string; size: string; leverage?: number; entry_price?: string; upnl?: string; liquidation_price?: string }[] }>(accountId, "GET", "/v2/positions", undefined, { net }) : Promise.resolve(null),
    ready ? strikeCall<{ available_balance?: string; margin_balance?: string; total_margin?: string; unrealized_pnl?: string }>(accountId, "GET", "/v2/account", undefined, { net }) : Promise.resolve(null),
  ]);
  const price = new Map((marks ?? []).map((m) => [m.s, Number(m.p)]));
  const markets = new Map<string, { price: number; maxLeverage: number }>();
  for (const [symbol, m] of Object.entries(info?.markets ?? {})) {
    const p = price.get(symbol) ?? 0;
    if (m.status === "trading" && p > 0) markets.set(symbol, { price: p, maxLeverage: Math.max(1, ...(m.margin_tiers ?? []).map((t) => t.max_leverage)) });
  }
  const positions = pos && pos.ok ? (pos.data.positions ?? []).map((p) => ({ symbol: p.symbol, size: Number(p.size) || 0, leverage: p.leverage, entry: Number(p.entry_price) || undefined, pnl: Number(p.upnl) || 0, liquidation: Number(p.liquidation_price) || undefined })) : [];
  const account = acc && acc.ok ? { available: Number(acc.data.available_balance) || 0, equity: Number(acc.data.margin_balance) || 0, margin: Number(acc.data.total_margin) || 0, unrealized: Number(acc.data.unrealized_pnl) || 0 } : undefined;
  return { ready, markets, positions, ...(pos && !pos.ok ? { positionsUnread: true } : {}), ...(account ? { account } : {}), cap: maxStrikeOrderUsd() };
}

import { type LivePosition, microToDollars, USDC_MINT } from "../predict/live.ts";

const BASE = "https://api.jup.ag/prediction/v1";

/** Whether live orders are on; the server turns them off with PREDICT_LIVE_TRADING=0. */
export const liveTradingOn = () => process.env.PREDICT_LIVE_TRADING !== "0";

/** The most one order may spend while this is new, in dollars. */
export const maxOrderUsd = () => {
  const n = Number(process.env.PREDICT_LIVE_MAX_USD);
  return Number.isFinite(n) && n > 0 ? n : 100;
};

export type BuiltOrder = { ok: true; tx: string; contracts: string | null } | { ok: false; status: number; error: string };

/**
 * Asks Jupiter for an unsigned order that buys YES or NO in one market, paid in USDC from the wallet. Nothing is signed or sent here: the wallet does that, and Jupiter's keepers
 * fill the order on the underlying market.
 */
export async function buildBuyOrder(owner: string, marketId: string, isYes: boolean, dollars: number): Promise<BuiltOrder> {
  const key = process.env.JUPITER_API_KEY;
  try {
    const res = await fetch(`${BASE}/orders`, {
      method: "POST",
      headers: { "content-type": "application/json", ...(key ? { "x-api-key": key } : {}) },
      body: JSON.stringify({ ownerPubkey: owner, marketId, isYes, isBuy: true, depositAmount: String(Math.round(dollars * 1_000_000)), depositMint: USDC_MINT }),
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await res.json().catch(() => ({}))) as { transaction?: string; order?: { contractsDecimal?: string | number }; error?: string | { code?: string; message?: string }; message?: string };
    if (!res.ok || !body.transaction) {
      const code = typeof body.error === "object" ? body.error?.code : body.error;
      const text = typeof body.error === "object" ? body.error?.message : (body.message ?? body.error);
      if (/unsupported_region/i.test(`${code} ${text}`)) return { ok: false, status: 403, error: "Trading isn't available in your region." };
      return { ok: false, status: res.status === 400 ? 400 : 502, error: typeof text === "string" && text && res.status === 400 ? text : "Jupiter couldn't build this order right now. Try again in a moment." };
    }
    return { ok: true, tx: body.transaction, contracts: body.order?.contractsDecimal != null ? String(body.order.contractsDecimal) : null };
  } catch (e) {
    console.error("predict: could not build an order:", e instanceof Error ? e.message : "unknown error");
    return { ok: false, status: 502, error: "Jupiter couldn't be reached. Try again in a moment." };
  }
}

const keyHeader = (): Record<string, string> => (process.env.JUPITER_API_KEY ? { "x-api-key": process.env.JUPITER_API_KEY } : {});
const num = (v: unknown): number => {
  const n = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(n) ? n : 0;
};

interface RawPosition {
  pubkey?: string;
  marketId?: string;
  isYes?: boolean;
  contracts?: string | number;
  avgPriceUsd?: string | number;
  valueUsd?: string | number;
  pnlUsd?: string | number;
  claimable?: boolean;
  payoutUsd?: string | number;
  marketMetadata?: { title?: string };
  eventMetadata?: { title?: string };
  market?: { title?: string };
}

/** The wallet's open positions on Jupiter's prediction markets, or null when they can't be read. */
export async function listPositions(owner: string): Promise<LivePosition[] | null> {
  try {
    const res = await fetch(`${BASE}/positions?ownerPubkey=${encodeURIComponent(owner)}`, { headers: keyHeader(), signal: AbortSignal.timeout(10_000), cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = (await res.json()) as { data?: RawPosition[] };
    return (body.data ?? []).flatMap((p) => {
      if (!p.pubkey || !p.marketId) return [];
      const ev = p.eventMetadata?.title ?? "";
      const mk = p.marketMetadata?.title ?? p.market?.title ?? "";
      return [{
        id: p.pubkey,
        marketId: p.marketId,
        title: ev && mk && ev !== mk ? `${ev}: ${mk}` : ev || mk || p.marketId,
        isYes: p.isYes !== false,
        contracts: num(p.contracts),
        avg: microToDollars(num(p.avgPriceUsd)),
        value: microToDollars(num(p.valueUsd)),
        pnl: microToDollars(num(p.pnlUsd)),
        claimable: p.claimable === true,
        payout: microToDollars(num(p.payoutUsd)),
      }];
    });
  } catch (e) {
    console.error("predict: could not read positions:", e instanceof Error ? e.message : "unknown error");
    return null;
  }
}

export type BuiltTx = { ok: true; tx: string } | { ok: false; status: number; error: string };

/** An unsigned transaction that sells a whole position ("close") or collects a settled one ("claim"). The wallet signs it; nothing is sent here. */
export async function buildPositionTx(action: "close" | "claim", owner: string, position: string): Promise<BuiltTx> {
  try {
    const res = await fetch(`${BASE}/positions/${position}${action === "claim" ? "/claim" : ""}`, {
      method: action === "claim" ? "POST" : "DELETE",
      headers: { "content-type": "application/json", ...keyHeader() },
      body: JSON.stringify({ ownerPubkey: owner }),
      signal: AbortSignal.timeout(15_000),
    });
    const body = (await res.json().catch(() => ({}))) as { transaction?: string; message?: string };
    if (!res.ok || !body.transaction) {
      if (/unsupported_region/i.test(JSON.stringify(body))) return { ok: false, status: 403, error: "Trading isn't available in your region." };
      return { ok: false, status: res.status === 400 ? 400 : 502, error: res.status === 400 && body.message ? body.message : "Jupiter couldn't build this right now. Try again in a moment." };
    }
    return { ok: true, tx: body.transaction };
  } catch (e) {
    console.error("predict: could not build a position transaction:", e instanceof Error ? e.message : "unknown error");
    return { ok: false, status: 502, error: "Jupiter couldn't be reached. Try again in a moment." };
  }
}

import { getAddressDecoder } from "@solana/kit";
import type { ChainId } from "../chain/chains.ts";
import type { ClosedPerp, CloseReason } from "../perps/paper.ts";
import { fromTokenKey, marketName } from "./book.ts";
/** The app's devnet RPC (the same address program.ts has; not imported from account.ts so this file loads on its own, as the tests need). */
const PAPER_RPC = "/api/paper/rpc";

/**
 * The demo account's history, read from the program's events in its transactions' logs: spot trades, perp positions closed (by the person, a stop, a take profit or
 * liquidation), and resets. Money is dollars with 6 decimals, prices have 12, sizes 8.
 */

/** One spot trade, as the program recorded it. */
export interface PaperTrade {
  signature: string;
  /** Seconds since 1970, from the block (null when the network did not say). */
  time: number | null;
  /** Its place in the account's history, oldest first: across trades, closes and resets. */
  order: number;
  side: "buy" | "sell";
  mint: string;
  chain: ChainId;
  /** In the token's smallest unit. */
  amount: bigint;
  decimals: number;
  /** Dollars for one whole token, with 12 decimals. */
  price: bigint;
  /** Dollars spent (a buy) or received (a sell), with 6 decimals. */
  usd: bigint;
  /** For a sell: what was received less its share of the cost. Zero for a buy. */
  pnl: bigint;
  tradeNumber: bigint;
}

/** One perp position (or part of one) closed, as the program recorded it. */
export interface PerpClose {
  signature: string;
  time: number | null;
  order: number;
  market: string;
  side: "long" | "short";
  size: bigint;
  entryPx: bigint;
  exitPx: bigint;
  leverage: number;
  marginIn: bigint;
  pnl: bigint;
  fees: bigint;
  funding: bigint;
  openedAt: number;
  reason: CloseReason;
}

export interface DemoHistory {
  trades: PaperTrade[];
  closes: PerpClose[];
  /** Where each reset falls in `order`. */
  resets: number[];
}

/** The first eight bytes of each event (from the program's IDL). */
const SPOT_TRADE = [247, 150, 213, 149, 229, 24, 169, 164];
const PERP_CLOSED = [25, 220, 209, 211, 186, 187, 1, 4];
const DEMO_RESET = [18, 249, 236, 91, 37, 25, 74, 97];
const SPOT_BYTES = 8 + 32 + 32 + 1 + 8 + 8 + 1 + 8 + 8 + 8;
const CLOSED_BYTES = 8 + 32 + 32 + 1 + 8 + 8 + 8 + 1 + 8 + 8 + 8 + 8 + 8 + 1;
const RESET_BYTES = 8 + 32 + 4;
const REASONS: CloseReason[] = ["close", "stop", "trim", "liquidated"];
const decoder = getAddressDecoder();

const fromBase64 = (b64: string): Uint8Array | null => {
  try {
    return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
};

const starts = (bytes: Uint8Array, tag: number[]) => tag.every((b, i) => bytes[i] === b);

type Event = { kind: "trade"; trade: Omit<PaperTrade, "signature" | "time" | "order"> } | { kind: "close"; close: Omit<PerpClose, "signature" | "time" | "order"> } | { kind: "reset" };

/**
 * The events in a transaction's log lines, in the order they happened. The program writes each as a line "Program data: <base64>"; a line that is none of these, is cut
 * short, or is about another wallet (`trader`), is left out.
 */
export function decodeEvents(logs: string[], trader?: string): Event[] {
  const out: Event[] = [];
  for (const line of logs) {
    const at = line.indexOf("Program data: ");
    if (at < 0) continue;
    const bytes = fromBase64(line.slice(at + "Program data: ".length).trim());
    if (!bytes || bytes.length < 40) continue;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    if (trader && decoder.decode(bytes.slice(8, 40)) !== trader) continue;
    if (starts(bytes, SPOT_TRADE) && bytes.length >= SPOT_BYTES) {
      const t = fromTokenKey(decoder.decode(bytes.slice(40, 72)));
      out.push({
        kind: "trade",
        trade: { mint: t.address, chain: t.chain, side: bytes[72] === 1 ? "sell" : "buy", amount: view.getBigUint64(73, true), price: view.getBigUint64(81, true), decimals: bytes[89], usd: view.getBigUint64(90, true), pnl: view.getBigInt64(98, true), tradeNumber: view.getBigUint64(106, true) },
      });
    } else if (starts(bytes, PERP_CLOSED) && bytes.length >= CLOSED_BYTES) {
      out.push({
        kind: "close",
        close: {
          market: marketName(bytes.slice(40, 72)),
          side: bytes[72] === 1 ? "short" : "long",
          size: view.getBigUint64(73, true),
          entryPx: view.getBigUint64(81, true),
          exitPx: view.getBigUint64(89, true),
          leverage: bytes[97],
          marginIn: view.getBigUint64(98, true),
          pnl: view.getBigInt64(106, true),
          fees: view.getBigUint64(114, true),
          funding: view.getBigInt64(122, true),
          openedAt: Number(view.getBigInt64(130, true)),
          reason: REASONS[bytes[138]] ?? "close",
        },
      });
    } else if (starts(bytes, DEMO_RESET) && bytes.length >= RESET_BYTES) {
      out.push({ kind: "reset" });
    }
  }
  return out;
}

async function rpc<T>(method: string, params: unknown[], url = PAPER_RPC): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), cache: "no-store" });
  const j = (await res.json().catch(() => null)) as { result?: T; error?: { message?: string } } | null;
  if (!res.ok || !j || j.error) throw new Error(j?.error?.message ?? "The history couldn't be read.");
  return j.result as T;
}

/** A transaction never changes once it is on the chain, so each is read once. */
const seen = new Map<string, Event[]>();

/** The demo account's history: its recent transactions (`limit`, at most 50) and the events in each. The server passes its own RPC address (`rpcUrl`). */
export async function fetchPaperHistory(accountAddress: string, trader: string, limit = 50, rpcUrl = PAPER_RPC): Promise<DemoHistory> {
  const sigs = await rpc<{ signature: string; err: unknown; blockTime: number | null }[]>("getSignaturesForAddress", [accountAddress, { limit: Math.min(50, limit), commitment: "confirmed" }], rpcUrl);
  // Oldest first, so each event's place in the history is its transaction's, then its place in the transaction.
  const ok = sigs.filter((s) => s.err === null).reverse();
  const found: (Event[] | null)[] = new Array(ok.length).fill(null);
  let next = 0;
  const worker = async () => {
    while (next < ok.length) {
      const i = next++;
      const s = ok[i];
      let events = seen.get(s.signature);
      if (!events) {
        const tx = await rpc<{ meta?: { logMessages?: string[] | null } | null } | null>("getTransaction", [s.signature, { encoding: "json", maxSupportedTransactionVersion: 0, commitment: "confirmed" }], rpcUrl).catch(() => null);
        if (!tx) continue; // not readable yet: it is looked at again next time
        events = decodeEvents(tx.meta?.logMessages ?? [], trader);
        seen.set(s.signature, events);
      }
      found[i] = events;
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  const history: DemoHistory = { trades: [], closes: [], resets: [] };
  found.forEach((events, i) => {
    (events ?? []).forEach((e, j) => {
      const at = { signature: ok[i].signature, time: ok[i].blockTime, order: i * 100 + j };
      if (e.kind === "trade") history.trades.push({ ...e.trade, ...at });
      else if (e.kind === "close") history.closes.push({ ...e.close, ...at });
      else history.resets.push(at.order);
    });
  });
  return history;
}

/** One finished spot trade: a token from the buy that opened it to the sell that closed it. Dollars with 6 decimals. */
export interface ClosedPaperTrade {
  mint: string;
  chain: ChainId;
  decimals: number;
  invested: bigint;
  received: bigint;
  /** The tokens bought and sold over the trade, in their smallest unit. */
  bought: bigint;
  sold: bigint;
  /** received - invested */
  result: bigint;
  /** The gain in percent of what was invested. */
  pct: number | null;
  /** Seconds since 1970: the first buy, and the sell that closed it (null when the network did not say). */
  openedAt: number | null;
  closedAt: number | null;
  buys: number;
  sells: number;
  /** The signature of the sell that closed it, and its place in the history. */
  signature: string;
  order: number;
}

/** One spot trade as it stands (open) or ended (closed): what went in and came out, and the tokens bought and sold, which give the average entry and exit. */
interface Cycle {
  held: bigint;
  invested: bigint;
  received: bigint;
  bought: bigint;
  sold: bigint;
  openedAt: number | null;
  buys: number;
  sells: number;
}

/** Follows each token's trades through the history: a trade starts when the account goes from holding none to holding some and ends when it is back to none. */
function followTrades(trades: PaperTrade[], resets: number[]): { open: Map<string, Cycle & { mint: string; chain: ChainId; decimals: number }>; done: ClosedPaperTrade[] } {
  type Step = { order: number; trade?: PaperTrade };
  const steps: Step[] = [...trades.map((t) => ({ order: t.order, trade: t })), ...resets.map((order) => ({ order }))].sort((a, b) => a.order - b.order);
  const open = new Map<string, Cycle & { mint: string; chain: ChainId; decimals: number }>();
  const done: ClosedPaperTrade[] = [];
  for (const { trade: t } of steps) {
    if (!t) {
      open.clear();
      continue;
    }
    const k = `${t.chain}:${t.mint}`;
    let c = open.get(k);
    if (t.side === "buy") {
      if (!c) open.set(k, (c = { mint: t.mint, chain: t.chain, decimals: t.decimals, held: 0n, invested: 0n, received: 0n, bought: 0n, sold: 0n, openedAt: t.time, buys: 0, sells: 0 }));
      c.held += t.amount;
      c.bought += t.amount;
      c.invested += t.usd;
      c.buys++;
      continue;
    }
    if (!c) continue;
    c.held -= t.amount;
    c.sold += t.amount;
    c.received += t.usd;
    c.sells++;
    if (c.held <= 0n) {
      const result = c.received - c.invested;
      done.push({ mint: t.mint, chain: t.chain, decimals: t.decimals, invested: c.invested, received: c.received, bought: c.bought, sold: c.sold, result, pct: c.invested > 0n ? (Number(result) / Number(c.invested)) * 100 : null, openedAt: c.openedAt, closedAt: t.time, buys: c.buys, sells: c.sells, signature: t.signature, order: t.order });
      open.delete(k);
    }
  }
  return { open, done };
}

/**
 * The finished spot trades: for each token, a trade starts when the account goes from holding none to holding some and ends when it is back to none, however many buys and
 * sells were between. A reset ends nothing (what was held is gone, not sold) and forgets what was open. A sell whose buy is older than what was read is left out. Newest first.
 */
export function closedPaperTrades(trades: PaperTrade[], resets: number[] = []): ClosedPaperTrade[] {
  return followTrades(trades, resets).done.sort((a, b) => b.order - a.order);
}

/** The spot trades still open, each with what went in and came out so far and the tokens bought and sold: their averages are the trade's entry and exit lines. */
export function openPaperTrades(trades: PaperTrade[], resets: number[] = []): { mint: string; chain: ChainId; decimals: number; invested: bigint; received: bigint; bought: bigint; sold: bigint }[] {
  return [...followTrades(trades, resets).open.values()];
}

/** The perp closes as the perps screens show finished trades, newest first. `symbolOf` names a market the way a trader does ("TSLA" for "xyz:TSLA"). */
export function closedPerps(closes: PerpClose[], symbolOf: (market: string) => string): ClosedPerp[] {
  const usd = (v: bigint) => Number(v) / 1e6;
  const px = (v: bigint) => Number(v) / 1e12;
  return [...closes]
    .sort((a, b) => b.order - a.order)
    .map((c) => ({
      id: `${c.signature}:${c.order}`,
      market: c.market,
      symbol: symbolOf(c.market),
      side: c.side,
      size: Number(c.size) / 1e8,
      entryPx: px(c.entryPx),
      exitPx: px(c.exitPx),
      leverage: c.leverage,
      marginIn: usd(c.marginIn),
      pnl: usd(c.pnl),
      fees: usd(c.fees),
      funding: usd(c.funding),
      openedAt: c.openedAt,
      closedAt: c.time ?? c.openedAt,
      reason: c.reason,
    }));
}

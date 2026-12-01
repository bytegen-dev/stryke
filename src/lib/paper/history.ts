import { getAddressDecoder } from "@solana/kit";
/** The app's devnet RPC (the same address account.ts uses; not imported from it so this file loads on its own, as the tests need). */
const PAPER_RPC = "/api/paper/rpc";

/** One paper trade, as the program recorded it in the transaction's log. */
export interface PaperTrade {
  signature: string;
  /** Seconds since 1970, from the block (null when the network did not say). */
  time: number | null;
  side: "buy" | "sell";
  mint: string;
  /** In the token's smallest unit. */
  tokenAmount: bigint;
  decimals: number;
  /** Paper lamports for one whole token. */
  priceLamports: bigint;
  /** Paper lamports spent (a buy) or received (a sell). */
  lamports: bigint;
  /** For a sell: what was received minus what the tokens cost. Zero for a buy. */
  pnlLamports: bigint;
  tradeNumber: bigint;
}

/** The first eight bytes of the program's `TradeMade` event (from the program's IDL). */
const TRADE_MADE = [158, 167, 168, 196, 138, 150, 117, 55];
const EVENT_BYTES = 8 + 32 + 32 + 1 + 8 + 8 + 1 + 8 + 8 + 8;
const decoder = getAddressDecoder();

const fromBase64 = (b64: string): Uint8Array | null => {
  try {
    return Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
};

/**
 * The trades in a transaction's log lines. The program writes each trade as a line "Program data: <base64>"; a line that is not a `TradeMade` event, or is cut short, is
 * ignored. `trader` limits it to one wallet's trades.
 */
export function decodeTradeEvents(logs: string[], trader?: string): Omit<PaperTrade, "signature" | "time">[] {
  const out: Omit<PaperTrade, "signature" | "time">[] = [];
  for (const line of logs) {
    const at = line.indexOf("Program data: ");
    if (at < 0) continue;
    const bytes = fromBase64(line.slice(at + "Program data: ".length).trim());
    if (!bytes || bytes.length < EVENT_BYTES || !TRADE_MADE.every((b, i) => bytes[i] === b)) continue;
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const who = decoder.decode(bytes.slice(8, 40));
    if (trader && who !== trader) continue;
    out.push({
      mint: decoder.decode(bytes.slice(40, 72)),
      side: bytes[72] === 1 ? "sell" : "buy",
      tokenAmount: view.getBigUint64(73, true),
      priceLamports: view.getBigUint64(81, true),
      decimals: bytes[89],
      lamports: view.getBigUint64(90, true),
      pnlLamports: view.getBigInt64(98, true),
      tradeNumber: view.getBigUint64(106, true),
    });
  }
  return out;
}

async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  const res = await fetch(PAPER_RPC, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), cache: "no-store" });
  const j = (await res.json().catch(() => null)) as { result?: T; error?: { message?: string } } | null;
  if (!res.ok || !j || j.error) throw new Error(j?.error?.message ?? "The history couldn't be read.");
  return j.result as T;
}

/** A transaction never changes once it is on the chain, so each is read once. */
const seen = new Map<string, Omit<PaperTrade, "signature" | "time">[] & { time?: number | null }>();

/**
 * A paper account's trades, newest first: the account's recent transactions, and the trades the program logged in each. `limit` is how many transactions are looked at (at most 50).
 */
export async function fetchPaperHistory(accountAddress: string, trader: string, limit = 50): Promise<PaperTrade[]> {
  const sigs = await rpc<{ signature: string; err: unknown; blockTime: number | null }[]>("getSignaturesForAddress", [accountAddress, { limit: Math.min(50, limit), commitment: "confirmed" }]);
  const ok = sigs.filter((s) => s.err === null);
  const trades: PaperTrade[] = [];
  let next = 0;
  const worker = async () => {
    while (next < ok.length) {
      const s = ok[next++];
      let events = seen.get(s.signature);
      if (!events) {
        const tx = await rpc<{ meta?: { logMessages?: string[] | null } | null } | null>("getTransaction", [s.signature, { encoding: "json", maxSupportedTransactionVersion: 0, commitment: "confirmed" }]).catch(() => null);
        if (!tx) continue; // not readable yet: it is looked at again next time
        events = decodeTradeEvents(tx.meta?.logMessages ?? [], trader);
        seen.set(s.signature, events);
      }
      for (const e of events) trades.push({ ...e, signature: s.signature, time: s.blockTime });
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  return trades.sort((a, b) => (a.tradeNumber === b.tradeNumber ? 0 : a.tradeNumber < b.tradeNumber ? 1 : -1));
}

/** One finished paper trade: a position from the buy that opened it to the sell that closed it. Paper lamports. */
export interface ClosedPaperTrade {
  mint: string;
  decimals: number;
  invested: bigint;
  received: bigint;
  /** received - invested */
  result: bigint;
  /** The gain in percent of what was invested. */
  pct: number | null;
  /** Seconds since 1970: the first buy, and the sell that closed it (null when the network did not say). */
  openedAt: number | null;
  closedAt: number | null;
  buys: number;
  sells: number;
  /** The signature of the sell that closed it, and its number among the account's trades (for order). */
  signature: string;
  tradeNumber: bigint;
}

/**
 * The finished trades among a paper account's trades: for each token, a trade starts when the account goes from holding none to holding some and ends when it is back to none,
 * however many buys and sells were between. A position still open is not a finished trade, and a sell whose buy is not in `trades` (older than what was read) is left out. Newest first.
 */
export function closedPaperTrades(trades: PaperTrade[]): ClosedPaperTrade[] {
  const ordered = [...trades].sort((a, b) => (a.tradeNumber === b.tradeNumber ? 0 : a.tradeNumber < b.tradeNumber ? -1 : 1));
  type Cycle = { held: bigint; invested: bigint; received: bigint; openedAt: number | null; buys: number; sells: number };
  const open = new Map<string, Cycle>();
  const done: ClosedPaperTrade[] = [];
  for (const t of ordered) {
    let c = open.get(t.mint);
    if (t.side === "buy") {
      if (!c) open.set(t.mint, (c = { held: 0n, invested: 0n, received: 0n, openedAt: t.time, buys: 0, sells: 0 }));
      c.held += t.tokenAmount;
      c.invested += t.lamports;
      c.buys++;
      continue;
    }
    if (!c) continue; // a sell of tokens whose buy is older than what was read
    c.held -= t.tokenAmount;
    c.received += t.lamports;
    c.sells++;
    if (c.held <= 0n) {
      const result = c.received - c.invested;
      done.push({ mint: t.mint, decimals: t.decimals, invested: c.invested, received: c.received, result, pct: c.invested > 0n ? (Number(result) / Number(c.invested)) * 100 : null, openedAt: c.openedAt, closedAt: t.time, buys: c.buys, sells: c.sells, signature: t.signature, tradeNumber: t.tradeNumber });
      open.delete(t.mint);
    }
  }
  return done.sort((a, b) => (a.tradeNumber === b.tradeNumber ? 0 : a.tradeNumber < b.tradeNumber ? 1 : -1));
}

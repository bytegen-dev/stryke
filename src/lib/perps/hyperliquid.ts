import { encode } from "@msgpack/msgpack";
import { hexToBytes, keccak256, parseSignature, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";

/**
 * Trading on Hyperliquid itself, with real money, done as its own SDK does it (hyperliquid-python-sdk, `utils/signing.py`): the same encoding, the same hash and the same
 * signatures, checked against the SDK's own test values in tests/hyperliquid.test.ts.
 *
 * Two kinds of signature are used. An order, a cancel or a leverage change (an "L1 action") is signed by a trading key that the person's wallet approved once
 * (`approveAgent`), so orders go through without a wallet prompt each time; that key can trade but never withdraw. Approving that key and withdrawing are signed by the
 * person's own wallet ("user-signed" actions), every time.
 */

export const HYPERLIQUID_EXCHANGE_URL = "https://api.hyperliquid.xyz/exchange";
/** Hyperliquid's bridge on Arbitrum: USDC sent to it from a wallet lands in that wallet's Hyperliquid account, in about a minute. */
export const HYPERLIQUID_BRIDGE = "0x2Df1c51E09aECF9cacB7bc98cB1742757f163dF7";
/** Native USDC on Arbitrum, the only coin the bridge takes. */
export const ARBITRUM_USDC = "0xaf88d065e77c8cC2239327C5EDb3A432268e5831";
/** The bridge keeps anything under this: it is lost, so it is never sent. */
export const MIN_DEPOSIT_USDC = 5;
/** What Hyperliquid takes for a withdrawal to Arbitrum. */
export const WITHDRAW_FEE_USDC = 1;
/** The chain a user-signed action is signed on (Arbitrum, 42161). Any chain works; Arbitrum is the one wallets show the bridge on. */
export const SIGNATURE_CHAIN_ID = "0xa4b1";
/** The name the trading key is approved under. Approving again under the same name replaces the last key, so a person never has more than one from here. */
export const AGENT_NAME = "Stryke";
/** How far a market order may fill from the price it was sent at, as Hyperliquid's SDK allows by default. */
export const MARKET_SLIPPAGE = 0.05;
/** The same for a stop loss or take profit once it goes off: it must fill even in a fast market. */
export const TRIGGER_SLIPPAGE = 0.1;

const ZERO = "0x0000000000000000000000000000000000000000";

/** A number as Hyperliquid wants it on the wire: at most 8 decimals, no trailing zeros ("1670.1", "100"). Throws when that would change it. */
export function floatToWire(x: number): string {
  let s = x.toFixed(8);
  if (Math.abs(Number(s) - x) >= 1e-12) throw new Error(`${x} has too many decimals`);
  if (s.includes(".")) s = s.replace(/0+$/, "").replace(/\.$/, "");
  return s === "-0" ? "0" : s;
}

/** A price Hyperliquid accepts for a market with these size decimals: at most 5 significant figures and at most 6 - szDecimals decimals (a whole number is always fine). */
export function roundPx(px: number, szDecimals: number): number {
  if (Number.isInteger(px)) return px;
  return Number(Number(px.toPrecision(5)).toFixed(Math.max(0, 6 - szDecimals)));
}

/** A size rounded down to the market's size decimals. */
export function roundSize(size: number, szDecimals: number): number {
  const f = 10 ** szDecimals;
  return Math.floor(size * f + 1e-9) / f;
}

/** The worst price a market order of this side may fill at: the price moved by `slippage` against the order, then made valid. */
export const slippagePx = (px: number, isBuy: boolean, szDecimals: number, slippage = MARKET_SLIPPAGE): number => roundPx(px * (isBuy ? 1 + slippage : 1 - slippage), szDecimals);

export type Tif = "Ioc" | "Gtc" | "Alo";
/** One order as it is sent. The keys are in the SDK's order: the hash depends on it. */
export interface OrderWire {
  a: number;
  b: boolean;
  p: string;
  s: string;
  r: boolean;
  t: { limit: { tif: Tif } } | { trigger: { isMarket: boolean; triggerPx: string; tpsl: "tp" | "sl" } };
}

/** A limit order. A market order is an "Ioc" limit at `slippagePx`. */
export const limitWire = (asset: number, isBuy: boolean, px: number, size: number, reduceOnly: boolean, tif: Tif = "Ioc"): OrderWire => ({ a: asset, b: isBuy, p: floatToWire(px), s: floatToWire(size), r: reduceOnly, t: { limit: { tif } } });

/** A stop loss or take profit: when the mark price reaches `triggerPx`, a market order closes `size`. It only ever reduces the position. */
export const triggerWire = (asset: number, isBuy: boolean, triggerPx: number, limitPx: number, size: number, tpsl: "tp" | "sl"): OrderWire => ({ a: asset, b: isBuy, p: floatToWire(limitPx), s: floatToWire(size), r: true, t: { trigger: { isMarket: true, triggerPx: floatToWire(triggerPx), tpsl } } });

export const orderAction = (orders: OrderWire[], grouping: "na" | "normalTpsl" | "positionTpsl" = "na") => ({ type: "order", orders, grouping });
export const cancelAction = (cancels: { a: number; o: number }[]) => ({ type: "cancel", cancels });
/** USDC as Hyperliquid names it when moving it between exchanges: its name and token id. */
export const USDC_TOKEN = "USDC:0x6d1e7cde53ba9467b783cb7c530ce054";
/**
 * Moving USDC between a wallet's own accounts on Hyperliquid's exchanges ("" is its main perps, "xyz" the stock markets), signed by a trading key, so no wallet prompt. It can only
 * go to the wallet itself. The nonce is filled in when it is sent (`exchangeWith`), as it has to match the one signed.
 */
export const agentSendAsset = (wallet: string, sourceDex: string, destinationDex: string, amount: string) => ({ type: "agentSendAsset", destination: wallet, sourceDex, destinationDex, token: USDC_TOKEN, amount, fromSubAccount: "", nonce: 0 });
export const leverageAction = (asset: number, leverage: number, isCross: boolean) => ({ type: "updateLeverage", asset, isCross, leverage });

/** The hash an L1 action is signed by: its msgpack bytes, the nonce as 8 bytes, then whether it is for a vault (never, here). */
export function actionHash(action: unknown, nonce: number, vault: string | null = null, expiresAfter: number | null = null): Hex {
  const packed = encode(action, { ignoreUndefined: true });
  const tail: number[] = [];
  const be8 = (n: number) => {
    const b = new Uint8Array(8);
    new DataView(b.buffer).setBigUint64(0, BigInt(n));
    return [...b];
  };
  tail.push(...be8(nonce));
  if (vault === null) tail.push(0);
  else tail.push(1, ...hexToBytes(vault as Hex));
  if (expiresAfter !== null) tail.push(0, ...be8(expiresAfter));
  const bytes = new Uint8Array(packed.length + tail.length);
  bytes.set(packed, 0);
  bytes.set(tail, packed.length);
  return keccak256(bytes);
}

export interface HlSignature {
  r: Hex;
  s: Hex;
  v: number;
}

const split = (sig: Hex): HlSignature => {
  const p = parseSignature(sig);
  return { r: p.r, s: p.s, v: p.v !== undefined ? Number(p.v) : 27 + (p.yParity ?? 0) };
};

/** An L1 action (an order, a cancel, a leverage change) signed by a trading key, as the "phantom agent" Hyperliquid checks. */
export async function signL1(privateKey: Hex, action: unknown, nonce: number, isMainnet = true): Promise<HlSignature> {
  const account = privateKeyToAccount(privateKey);
  const sig = await account.signTypedData({
    domain: { chainId: 1337, name: "Exchange", verifyingContract: ZERO, version: "1" },
    types: { Agent: [{ name: "source", type: "string" }, { name: "connectionId", type: "bytes32" }] },
    primaryType: "Agent",
    message: { source: isMainnet ? "a" : "b", connectionId: actionHash(action, nonce) },
  });
  return split(sig);
}

/** Typed data for a wallet to sign (EIP-712), without the domain's own type, which wallets add. */
export interface TypedData {
  domain: { name: string; version: string; chainId: number; verifyingContract: `0x${string}` };
  types: Record<string, { name: string; type: string }[]>;
  primaryType: string;
  message: Record<string, unknown>;
}

const userSigned = (primaryType: string, fields: { name: string; type: string }[], message: Record<string, unknown>): TypedData => ({
  domain: { name: "HyperliquidSignTransaction", version: "1", chainId: parseInt(SIGNATURE_CHAIN_ID, 16), verifyingContract: ZERO },
  types: { [primaryType]: fields },
  primaryType,
  message: Object.fromEntries(fields.map((f) => [f.name, message[f.name]])),
});

const APPROVE_AGENT = [
  { name: "hyperliquidChain", type: "string" },
  { name: "agentAddress", type: "address" },
  { name: "agentName", type: "string" },
  { name: "nonce", type: "uint64" },
];
const WITHDRAW = [
  { name: "hyperliquidChain", type: "string" },
  { name: "destination", type: "string" },
  { name: "amount", type: "string" },
  { name: "time", type: "uint64" },
];
const USD_SEND = WITHDRAW;

/** Approving a trading key for the wallet: the action sent, and what the wallet signs. */
export function approveAgent(agentAddress: string, nonce: number, isMainnet = true) {
  const action = { type: "approveAgent", hyperliquidChain: isMainnet ? "Mainnet" : "Testnet", signatureChainId: SIGNATURE_CHAIN_ID, agentAddress, agentName: AGENT_NAME, nonce };
  return { action, typedData: userSigned("HyperliquidTransaction:ApproveAgent", APPROVE_AGENT, action) };
}

/** Withdrawing USDC to an address on Arbitrum (Hyperliquid takes WITHDRAW_FEE_USDC): the action sent, and what the wallet signs. */
export function withdraw(destination: string, amount: string, time: number, isMainnet = true) {
  const action = { type: "withdraw3", hyperliquidChain: isMainnet ? "Mainnet" : "Testnet", signatureChainId: SIGNATURE_CHAIN_ID, destination, amount, time };
  return { action, typedData: userSigned("HyperliquidTransaction:Withdraw", WITHDRAW, action) };
}

/** Sending USDC to another Hyperliquid account. Only used by the tests, to check user-signed signing against the SDK's values. */
export function usdSend(destination: string, amount: string, time: number, isMainnet = true) {
  const action = { type: "usdSend", hyperliquidChain: isMainnet ? "Mainnet" : "Testnet", signatureChainId: SIGNATURE_CHAIN_ID, destination, amount, time };
  return { action, typedData: userSigned("HyperliquidTransaction:UsdSend", USD_SEND, action) };
}

/** Typed data signed by a key (in tests and on the server), as {r, s, v}. */
export async function signTyped(privateKey: Hex, data: TypedData): Promise<HlSignature> {
  const sig = await privateKeyToAccount(privateKey).signTypedData(data as Parameters<ReturnType<typeof privateKeyToAccount>["signTypedData"]>[0]);
  return split(sig);
}

/** A wallet's hex signature as Hyperliquid takes it. */
export const toHlSignature = (sig: string): HlSignature => split(sig as Hex);

/** What one order came to: filled (with how much and at what average), resting on the book, or refused with Hyperliquid's reason. */
export type OrderStatus = { filled: { totalSz: number; avgPx: number; oid: number } } | { resting: { oid: number } } | { error: string };

/** The answer to an action: ok with each order's status (for an order or a cancel), or Hyperliquid's reason it was refused. */
export type ExchangeResult = { ok: true; statuses: OrderStatus[] } | { ok: false; error: string };

export function parseExchange(json: unknown): ExchangeResult {
  const j = json as { status?: unknown; response?: unknown } | null;
  if (!j || j.status !== "ok") return { ok: false, error: typeof j?.response === "string" ? j.response : "Hyperliquid refused it." };
  const data = (j.response as { data?: { statuses?: unknown } } | undefined)?.data;
  const raw = Array.isArray(data?.statuses) ? data.statuses : [];
  const statuses = raw.map((s): OrderStatus => {
    if (s && typeof s === "object") {
      const o = s as { filled?: { totalSz?: unknown; avgPx?: unknown; oid?: unknown }; resting?: { oid?: unknown }; error?: unknown };
      if (o.filled) return { filled: { totalSz: Number(o.filled.totalSz), avgPx: Number(o.filled.avgPx), oid: Number(o.filled.oid) } };
      if (o.resting) return { resting: { oid: Number(o.resting.oid) } };
      if (typeof o.error === "string") return { error: o.error };
    }
    return { error: typeof s === "string" ? s : "Unknown answer" };
  });
  return { ok: true, statuses };
}

/** An open position on Hyperliquid, as its account reads. */
export interface LivePosition {
  coin: string;
  side: "long" | "short";
  /** Always positive. */
  size: number;
  entryPx: number;
  leverage: number;
  isCross: boolean;
  liquidationPx: number | null;
  marginUsed: number;
  unrealizedPnl: number;
  /** Unrealized result over the margin, in percent. */
  roePct: number;
  /** Funding paid since it opened: positive is paid, negative received. */
  funding: number;
}

export interface LiveSummary {
  /** Everything in the account at current prices. */
  accountValue: number;
  marginUsed: number;
  /** What can be withdrawn or put into a new position now. */
  withdrawable: number;
  positions: LivePosition[];
}

const n = (v: unknown): number => {
  const x = typeof v === "string" ? Number(v) : typeof v === "number" ? v : NaN;
  return Number.isFinite(x) ? x : 0;
};

/** Perps P&L over the last day, week and month, in dollars. */
export type PerpPnl = { "24h": number; "7d": number; "30d": number };

/**
 * `portfolio` as perps P&L over each window: how far the perps P&L line moved from its first point to its last (realized and unrealized, after fees), from Hyperliquid's own
 * `perpDay`, `perpWeek` and `perpMonth` histories. A window that isn't there, or isn't shaped as expected, counts as 0.
 */
export function parsePerpPnl(json: unknown): PerpPnl {
  const windows = new Map(Array.isArray(json) ? json.filter((e): e is [string, unknown] => Array.isArray(e) && typeof e[0] === "string") : []);
  const moved = (name: string): number => {
    const history = (windows.get(name) as { pnlHistory?: unknown } | undefined)?.pnlHistory;
    if (!Array.isArray(history) || history.length < 2) return 0;
    const at = (point: unknown) => Number(Array.isArray(point) ? point[1] : NaN);
    const d = at(history[history.length - 1]) - at(history[0]);
    return Number.isFinite(d) ? d : 0;
  };
  return { "24h": moved("perpDay"), "7d": moved("perpWeek"), "30d": moved("perpMonth") };
}

/** `clearinghouseState` as a summary. Anything not shaped as expected reads as an empty account. */
export function parseClearinghouse(json: unknown): LiveSummary {
  const j = (json ?? {}) as { marginSummary?: Record<string, unknown>; withdrawable?: unknown; assetPositions?: unknown };
  const positions: LivePosition[] = [];
  for (const ap of Array.isArray(j.assetPositions) ? j.assetPositions : []) {
    const p = (ap as { position?: Record<string, unknown> } | null)?.position;
    if (!p || typeof p.coin !== "string") continue;
    const szi = n(p.szi);
    if (szi === 0) continue;
    const lev = (p.leverage ?? {}) as { type?: unknown; value?: unknown };
    const liq = p.liquidationPx == null ? null : n(p.liquidationPx);
    positions.push({
      coin: p.coin,
      side: szi > 0 ? "long" : "short",
      size: Math.abs(szi),
      entryPx: n(p.entryPx),
      leverage: n(lev.value) || 1,
      isCross: lev.type !== "isolated",
      liquidationPx: liq && liq > 0 ? liq : null,
      marginUsed: n(p.marginUsed),
      unrealizedPnl: n(p.unrealizedPnl),
      roePct: n(p.returnOnEquity) * 100,
      funding: n((p.cumFunding as { sinceOpen?: unknown } | undefined)?.sinceOpen),
    });
  }
  return { accountValue: n(j.marginSummary?.accountValue), marginUsed: n(j.marginSummary?.totalMarginUsed), withdrawable: n(j.withdrawable), positions };
}

/** An order waiting on Hyperliquid (`frontendOpenOrders`): a stop or take profit, or a limit order placed elsewhere. */
export interface LiveOrder {
  coin: string;
  oid: number;
  isBuy: boolean;
  size: number;
  limitPx: number;
  triggerPx: number | null;
  /** "sl" or "tp" for a stop loss or take profit, else null. */
  tpsl: "sl" | "tp" | null;
  reduceOnly: boolean;
  /** Set to close the whole position, whatever its size (Hyperliquid shows its size as 0). */
  wholePosition: boolean;
}

export function parseOpenOrders(json: unknown): LiveOrder[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((raw): LiveOrder[] => {
    const o = raw as Record<string, unknown> | null;
    if (!o || typeof o.coin !== "string") return [];
    const type = String(o.orderType ?? "");
    const tpsl = /^stop/i.test(type) ? "sl" : /^take profit/i.test(type) ? "tp" : null;
    return [{ coin: o.coin, oid: n(o.oid), isBuy: o.side === "B", size: n(o.sz), limitPx: n(o.limitPx), triggerPx: o.isTrigger ? n(o.triggerPx) : null, tpsl, reduceOnly: o.reduceOnly === true, wholePosition: o.isPositionTpsl === true }];
  });
}

/** A fill of the person's (`userFills`), newest first. */
export interface LiveFill {
  coin: string;
  px: number;
  size: number;
  /** "Open Long", "Close Short" and the like. */
  dir: string;
  /** The result it realized, before the fee. */
  closedPnl: number;
  fee: number;
  time: number;
  oid: number;
  tid: number;
  /** The position's size before this fill: 0 when it opened one. */
  startPosition: number;
  liquidation: boolean;
}

export function parseFills(json: unknown): LiveFill[] {
  if (!Array.isArray(json)) return [];
  return json.flatMap((raw): LiveFill[] => {
    const f = raw as Record<string, unknown> | null;
    if (!f || typeof f.coin !== "string") return [];
    return [{ coin: f.coin, px: n(f.px), size: n(f.sz), dir: String(f.dir ?? ""), closedPnl: n(f.closedPnl), fee: n(f.fee), time: n(f.time), oid: n(f.oid), tid: n(f.tid), startPosition: n(f.startPosition), liquidation: Boolean(f.liquidation) }];
  });
}

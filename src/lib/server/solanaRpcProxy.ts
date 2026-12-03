import { NextResponse } from "next/server";
import { isAddressFor } from "../chain/chains.ts";
import { hitRateLimit } from "../rateLimit.ts";
import { isPaperTransaction } from "./paperTx.ts";
import { accountFor } from "./auth.ts";
import { solanaEndpoint, solanaRpcRaw, type SolanaCluster } from "../chain/solanaRpc.ts";

const NO_STORE = { "cache-control": "no-store" };
const METHODS = new Set(["getAccountInfo", "getBalance", "getLatestBlockhash", "getTokenAccountsByOwner", "sendTransaction", "getSignaturesForAddress", "getTransaction"]);
/** The reads of an account's history: for paper trading (devnet) only. */
const HISTORY = new Set(["getSignaturesForAddress", "getTransaction"]);
const COMMITMENTS = new Set(["processed", "confirmed", "finalized"]);

interface RpcRequest {
  id?: string | number | null;
  jsonrpc?: string;
  method?: string;
  params?: unknown[];
}

/** Where a cluster's RPC is: see solanaRpc.ts (Alchemy first, never Helius for paper trading). Kept under this name for the callers that take one address. */
export const rpcEndpoint = solanaEndpoint;
export type { SolanaCluster };

/** Authenticated, method-limited Solana RPC proxy; provider credentials stay on the server. */
export async function proxySolanaRpc(request: Request, cluster: SolanaCluster = "mainnet") {
  const account = await accountFor(request);
  if (!account) return NextResponse.json({ error: "Connect your wallet first." }, { status: 401, headers: NO_STORE });

  const length = Number(request.headers.get("content-length") ?? 0);
  if (length > 16_384) return NextResponse.json({ error: "RPC request is too large." }, { status: 413, headers: NO_STORE });
  const raw = await request.text();
  if (raw.length > 16_384) return NextResponse.json({ error: "RPC request is too large." }, { status: 413, headers: NO_STORE });
  let body: RpcRequest;
  try {
    body = JSON.parse(raw) as RpcRequest;
  } catch {
    return NextResponse.json({ error: "Invalid RPC request." }, { status: 400, headers: NO_STORE });
  }
  const params = Array.isArray(body.params) ? body.params : [];
  // A signed transaction is passed on for devnet only (a wallet that signs without sending, such as a Privy one, needs somewhere to send it), a limited number a minute.
  if (body.method === "sendTransaction") {
    if (cluster !== "devnet") return NextResponse.json({ jsonrpc: "2.0", id: body.id ?? null, error: { code: -32600, message: "Unsupported Solana RPC request." } }, { status: 400, headers: NO_STORE });
    if (typeof params[0] !== "string" || !isPaperTransaction(params[0])) return NextResponse.json({ jsonrpc: "2.0", id: body.id ?? null, error: { code: -32600, message: "Only paper trading transactions can be sent here." } }, { status: 400, headers: NO_STORE });
    const limit = await hitRateLimit(`rpc-send:${account.id}`, 60, 60);
    if (!limit.ok) return NextResponse.json({ jsonrpc: "2.0", id: body.id ?? null, error: { code: -32005, message: "Too many transactions. Try again in a moment." } }, { status: 429, headers: { ...NO_STORE, "retry-after": String(limit.resetSeconds) } });
  }
  // The history reads (what a paper account did) are for devnet only, a limited number a minute.
  if (body.method && HISTORY.has(body.method)) {
    if (cluster !== "devnet") return NextResponse.json({ jsonrpc: "2.0", id: body.id ?? null, error: { code: -32600, message: "Unsupported Solana RPC request." } }, { status: 400, headers: NO_STORE });
    const limit = await hitRateLimit(`rpc-history:${account.id}`, 300, 60);
    if (!limit.ok) return NextResponse.json({ jsonrpc: "2.0", id: body.id ?? null, error: { code: -32005, message: "Too many requests. Try again in a moment." } }, { status: 429, headers: { ...NO_STORE, "retry-after": String(limit.resetSeconds) } });
  }
  if (!body.method || !METHODS.has(body.method) || !validParams(body.method, params)) {
    return NextResponse.json({ jsonrpc: "2.0", id: body.id ?? null, error: { code: -32600, message: "Unsupported Solana RPC request." } }, { status: 400, headers: NO_STORE });
  }

  // Each place in turn (solanaRpc.ts), so one that is busy or out of credits does not stop the page. When all of them are busy, that is what the page is told.
  const upstream = await solanaRpcRaw(cluster, raw, 15_000);
  if (!upstream.ok) {
    const busy = upstream.status === 429;
    return NextResponse.json(
      { jsonrpc: "2.0", id: body.id ?? null, error: { code: busy ? -32005 : -32000, message: busy ? "The Solana network is busy. Try again in a moment." : "The Solana network couldn't be reached." } },
      { status: busy ? 429 : 502, headers: NO_STORE },
    );
  }
  return new Response(upstream.text, { status: 200, headers: { ...NO_STORE, "content-type": "application/json" } });
}

/** A base58 transaction signature (64 bytes: 86 to 88 characters). */
const SIGNATURE = /^[1-9A-HJ-NP-Za-km-z]{80,90}$/;

function validParams(method: string, params: unknown[]): boolean {
  if (method === "getSignaturesForAddress") {
    const [addr, options] = params;
    if (params.length > 2 || typeof addr !== "string" || !isAddressFor("solana", addr)) return false;
    if (options === undefined) return true;
    if (!options || typeof options !== "object" || Array.isArray(options)) return false;
    const o = options as Record<string, unknown>;
    if (Object.keys(o).some((k) => k !== "limit" && k !== "commitment")) return false;
    return (o.limit === undefined || (Number.isInteger(o.limit) && (o.limit as number) >= 1 && (o.limit as number) <= 50)) && isConfig(o);
  }
  if (method === "getTransaction") {
    const [sig, options] = params;
    if (params.length !== 2 || typeof sig !== "string" || !SIGNATURE.test(sig) || !options || typeof options !== "object" || Array.isArray(options)) return false;
    const o = options as Record<string, unknown>;
    return Object.keys(o).every((k) => ["encoding", "maxSupportedTransactionVersion", "commitment"].includes(k)) && o.encoding === "json" && o.maxSupportedTransactionVersion === 0 && isConfig(o);
  }
  if (method === "getLatestBlockhash") {
    return params.length <= 1 && (!params[0] || isConfig(params[0]));
  }
  if (method === "sendTransaction") {
    // A transaction is at most 1,232 bytes, so at most 1,644 characters of base64.
    const [tx, options] = params;
    const okOptions = options === undefined || (!!options && typeof options === "object" && !Array.isArray(options) && (options as Record<string, unknown>).encoding === "base64" && (options as Record<string, unknown>).skipPreflight !== true && isConfig({ commitment: (options as Record<string, unknown>).preflightCommitment }));
    return params.length <= 2 && typeof tx === "string" && tx.length > 0 && tx.length <= 1_700 && /^[A-Za-z0-9+/]+={0,2}$/.test(tx) && okOptions;
  }
  const owner = params[0];
  if (typeof owner !== "string" || !isAddressFor("solana", owner)) return false;
  if (method === "getBalance") return params.length <= 2 && (!params[1] || isConfig(params[1]));
  if (method === "getAccountInfo") {
    return params.length <= 2 && (!params[1] || (isConfig(params[1]) && (params[1] as Record<string, unknown>).encoding === "base64"));
  }
  if (method === "getTokenAccountsByOwner") {
    const filter = params[1];
    const options = params[2];
    if (!filter || typeof filter !== "object" || Array.isArray(filter) || !options || typeof options !== "object" || Array.isArray(options)) return false;
    const entries = Object.entries(filter);
    const validFilter = entries.length === 1 && ["programId", "mint"].includes(entries[0][0]) && typeof entries[0][1] === "string" && isAddressFor("solana", entries[0][1]);
    return params.length === 3 && validFilter && (options as Record<string, unknown>).encoding === "jsonParsed" && isConfig(options);
  }
  return false;
}

function isConfig(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const config = value as Record<string, unknown>;
  return config.commitment === undefined || (typeof config.commitment === "string" && COMMITMENTS.has(config.commitment));
}

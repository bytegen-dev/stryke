import { PrivyClient } from "@privy-io/node";
import { address, appendTransactionMessageInstructions, compileTransaction, createNoopSigner, createTransactionMessage, getBase58Decoder, getBase64EncodedWireTransaction, pipe, setTransactionMessageFeePayer, setTransactionMessageLifetimeUsingBlockhash, type Blockhash, type Instruction } from "@solana/kit";
import { getTransferSolInstruction } from "@solana-program/system";
import { findAssociatedTokenPda, getTransferCheckedInstruction, TOKEN_PROGRAM_ADDRESS } from "@solana-program/token";
import { solanaRpcRaw } from "../chain/solanaRpc.ts";
import { createAtaIfMissing, USDC_MINT } from "../perps/jupiterLive.ts";
import { privyAppId, privyConfigured } from "../privy/server.ts";
import { checkTokens } from "../safety/check.ts";
import { JUPITER, HIGH_IMPACT_PCT } from "../wallet/swap.ts";
import type { AgentWallet } from "../agentWallet/store.ts";
import { getStores, type Stores } from "./stores.ts";

/**
 * A CoTrader's own wallet, for real money. The person owns it; the app is an extra signer, with a key it holds in PRIVY_AGENT_PRIVATE_KEY, so a trade asked for in chat
 * happens without a popup. That makes the limits here the protection: an order cap, a daily cap, a stop switch, no buying of coins that can be frozen or taken, one trade at
 * a time, and withdrawals only to the person's own wallets.
 */

export const USDC = String(USDC_MINT);
const SOL_MINT = "So11111111111111111111111111111111111111112";
const SYSTEM = "11111111111111111111111111111111";
const TOKEN_2022 = "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb";
/** SOL the wallet needs for fees and for opening a token account. */
export const MIN_SOL = 0.005;
export const DEFAULT_MAX_ORDER_USD = 10;
export const DEFAULT_MAX_DAY_USD = 50;
/** The most a person can set the limits to while this is experimental. */
export const CEILING_ORDER_USD = 500;
export const CEILING_DAY_USD = 2_000;
const SLIPPAGE_BPS = 100;
const CONFIRM_MS = 25_000;

export const agentWalletsOn = () => privyConfigured() && Boolean(process.env.PRIVY_AGENT_KEY_ID?.trim() && process.env.PRIVY_AGENT_PRIVATE_KEY?.trim());

/** Whatever is outside this server, so tests can stand in for it. */
export interface AgentWalletDeps {
  stores: Stores;
  createWallet: (did: string) => Promise<{ id: string; address: string }>;
  /** The person's own Solana wallets, as their login lists them: the only places money can be withdrawn to. */
  ownWallets: (did: string) => Promise<string[]>;
  sign: (walletId: string, transaction: string) => Promise<string>;
  rpc: <T>(method: string, params: unknown[]) => Promise<T>;
  fetch: typeof fetch;
  dangerous: (mint: string) => Promise<boolean>;
  now: () => number;
  wait: (ms: number) => Promise<void>;
}

let privy: PrivyClient | null = null;
const client = () => (privy ??= new PrivyClient({ appId: privyAppId(), appSecret: (process.env.PRIVY_APP_SECRET ?? "").trim() }));

/** Solana answered, and the answer was no. Anything else that goes wrong leaves it unknown whether a send arrived. */
export class Refused extends Error {}

async function rpc<T>(method: string, params: unknown[]): Promise<T> {
  const res = await solanaRpcRaw("mainnet", JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), 12_000);
  if (!res.ok) throw new Error("Solana couldn't be reached.");
  const body = JSON.parse(res.text) as { result?: T; error?: { message?: string } };
  if (body.error) throw new Refused(body.error.message ?? "Solana refused the request.");
  return body.result as T;
}

export const liveDeps = (): AgentWalletDeps => ({
  stores: getStores(),
  async createWallet(did) {
    const w = await client().wallets().create({ chain_type: "solana", owner: { user_id: did }, additional_signers: [{ signer_id: process.env.PRIVY_AGENT_KEY_ID!.trim() }] });
    return { id: w.id, address: w.address };
  },
  async ownWallets(did) {
    const user = (await client().users()._get(did)) as { linked_accounts?: { type?: string; chain_type?: string; address?: string }[] };
    return (user.linked_accounts ?? []).filter((a) => a.type === "wallet" && a.chain_type === "solana" && a.address).map((a) => a.address!);
  },
  async sign(walletId, transaction) {
    const out = await client().wallets().solana().signTransaction(walletId, { transaction, authorization_context: { authorization_private_keys: [process.env.PRIVY_AGENT_PRIVATE_KEY!.trim()] } });
    return out.signed_transaction;
  },
  rpc,
  fetch,
  dangerous: async (mint) => (await checkTokens("solana", [mint]))[mint]?.level === "danger",
  now: Date.now,
  wait: (ms) => new Promise((r) => setTimeout(r, ms)),
});

/** What went wrong, in words a person can act on. */
export class WalletError extends Error {
  /** The transaction left, and whether it went through is not known. */
  unsure?: boolean;
}

export async function createAgentWallet(accountId: string, agentId: string, deps = liveDeps()): Promise<AgentWallet> {
  const had = await deps.stores.agentWallets.get(accountId, agentId);
  if (had) return had;
  const did = await deps.stores.accounts.didOf(accountId);
  if (!did) throw new WalletError("Sign in with Privy to give a CoTrader a wallet.");
  const made = await deps.createWallet(did);
  const wallet: AgentWallet = { accountId, agentId, walletId: made.id, address: made.address, maxOrderUsd: DEFAULT_MAX_ORDER_USD, maxDayUsd: DEFAULT_MAX_DAY_USD, stopped: false, createdAt: deps.now() };
  await deps.stores.agentWallets.create(wallet);
  return (await deps.stores.agentWallets.get(accountId, agentId)) ?? wallet;
}

export interface WalletHoldings {
  sol: number;
  usdc: number;
  tokens: { mint: string; amount: number; raw: string; decimals: number }[];
}

export async function holdingsOf(owner: string, deps = liveDeps()): Promise<WalletHoldings> {
  type Accounts = { value: { account: { data: { parsed: { info: { mint: string; tokenAmount: { amount: string; decimals: number; uiAmount: number | null } } } } } }[] };
  const [balance, ...lists] = await Promise.all([
    deps.rpc<{ value: number }>("getBalance", [owner, { commitment: "confirmed" }]),
    ...[String(TOKEN_PROGRAM_ADDRESS), TOKEN_2022].map((programId) => deps.rpc<Accounts>("getTokenAccountsByOwner", [owner, { programId }, { encoding: "jsonParsed", commitment: "confirmed" }])),
  ]);
  const all = (lists as Accounts[]).flatMap((l) => l.value.map((v) => v.account.data.parsed.info)).filter((i) => i.tokenAmount.amount !== "0");
  return {
    sol: (balance as { value: number }).value / 1e9,
    usdc: all.filter((i) => i.mint === USDC).reduce((s, i) => s + (i.tokenAmount.uiAmount ?? 0), 0),
    tokens: all.filter((i) => i.mint !== USDC).map((i) => ({ mint: i.mint, amount: i.tokenAmount.uiAmount ?? 0, raw: i.tokenAmount.amount, decimals: i.tokenAmount.decimals })),
  };
}

/** Whether any of an account's wallets still holds money, which deleting a CoTrader or the account would strand. */
export async function holdsMoney(accountId: string, agentId?: string, deps = liveDeps()): Promise<boolean> {
  for (const w of await deps.stores.agentWallets.all(accountId)) {
    if (agentId && w.agentId !== agentId) continue;
    const h = await holdingsOf(w.address, deps);
    if (h.usdc >= 0.01 || h.tokens.length > 0 || h.sol >= MIN_SOL) return true;
  }
  return false;
}

export const signatureOf = (signed: string) => getBase58Decoder().decode(Buffer.from(signed, "base64").subarray(1, 65));

/** Signs, sends and waits. The signature is known before it is sent, so nothing that left is ever lost track of. */
export async function signAndSend(walletId: string, transaction: string, deps: AgentWalletDeps, sent: (signature: string) => Promise<void>): Promise<{ signature: string; confirmed: boolean }> {
  const signed = await deps.sign(walletId, transaction);
  const signature = signatureOf(signed);
  // Kept before it is sent: a connection lost during the send does not say whether it arrived.
  await sent(signature);
  try {
    await deps.rpc<string>("sendTransaction", [signed, { encoding: "base64", maxRetries: 5, preflightCommitment: "confirmed" }]);
  } catch (e) {
    // A second node may say the first one already took it: that is a send that worked.
    if (e instanceof Refused && !/already (been )?processed/i.test(e.message)) throw new WalletError("Solana refused the transaction, so nothing was swapped.");
  }
  const until = deps.now() + CONFIRM_MS;
  while (deps.now() < until) {
    await deps.wait(1_500);
    const status = (await deps.rpc<{ value: ({ err: unknown; confirmationStatus?: string } | null)[] }>("getSignatureStatuses", [[signature]]).catch(() => null))?.value[0];
    if (status?.err) throw new WalletError("The transaction failed on Solana. Nothing was swapped; the network fee was still paid.");
    if (status && status.confirmationStatus !== "processed") return { signature, confirmed: true };
  }
  return { signature, confirmed: false };
}

/** What a confirmed transaction did to the wallet: the fee, and how much of each mint came in or went out. */
async function outcomeOf(signature: string, owner: string, deps: AgentWalletDeps): Promise<{ feeSol: number; change: (mint: string) => number } | null> {
  type Balance = { mint: string; owner?: string; uiTokenAmount: { uiAmount: number | null } };
  const tx = await deps.rpc<{ meta?: { fee: number; preTokenBalances?: Balance[]; postTokenBalances?: Balance[] } } | null>("getTransaction", [signature, { encoding: "json", commitment: "confirmed", maxSupportedTransactionVersion: 0 }]).catch(() => null);
  if (!tx?.meta) return null;
  const sum = (rows: Balance[] | undefined, mint: string) => (rows ?? []).filter((b) => b.owner === owner && b.mint === mint).reduce((s, b) => s + (b.uiTokenAmount.uiAmount ?? 0), 0);
  return { feeSol: tx.meta.fee / 1e9, change: (mint) => sum(tx.meta!.postTokenBalances, mint) - sum(tx.meta!.preTokenBalances, mint) };
}

/** The most an outside-built transaction may take from the wallet: dollars of USDC, and for a sell that much of the token being sold. */
export interface MayTake {
  usd: number;
  token?: { mint: string; raw: bigint };
}

/** Fees and the rent of a few new accounts. */
const MAX_LAMPORTS_SPENT = 50_000_000;

/**
 * Jupiter builds some of what the wallet signs, so those are run against the network first and refused unless they take no more than was asked: no other token leaves, little
 * SOL is spent, and the wallet and its token accounts keep their owner, delegate and close authority.
 */
export async function spendsAtMost(tx: string, owner: string, may: MayTake, deps: AgentWalletDeps): Promise<void> {
  type Listed = { value: { pubkey: string; account: { data: [string, string] } }[] };
  const [balance, ...lists] = await Promise.all([
    deps.rpc<{ value: number }>("getBalance", [owner, { commitment: "confirmed" }]),
    ...[String(TOKEN_PROGRAM_ADDRESS), TOKEN_2022].map((programId) => deps.rpc<Listed>("getTokenAccountsByOwner", [owner, { programId }, { encoding: "base64", commitment: "confirmed" }])),
  ]);
  const held = (lists as Listed[]).flatMap((l) => l.value);
  const sim = await deps.rpc<{ value: { err: unknown; accounts?: ({ lamports: number; owner: string; data: [string, string] } | null)[] } }>("simulateTransaction", [
    tx,
    { encoding: "base64", sigVerify: false, replaceRecentBlockhash: true, commitment: "confirmed", accounts: { encoding: "base64", addresses: [owner, ...held.map((h) => h.pubkey)] } },
  ]);
  if (sim.value.err) throw new WalletError("It would not go through, so it was not signed.");
  const refuse = (why: string) => new WalletError(`It was not signed: it would ${why}.`);
  const [self, ...after] = sim.value.accounts ?? [];
  if (!self || self.owner !== SYSTEM) throw refuse("hand over control of the wallet");
  if ((balance as { value: number }).value - self.lamports > MAX_LAMPORTS_SPENT) throw refuse("spend too much SOL");
  const lost = new Map<string, bigint>();
  held.forEach((h, i) => {
    const was = Buffer.from(h.account.data[0], "base64");
    const now = after[i]?.data[0] ? Buffer.from(after[i]!.data[0], "base64") : null;
    // A token account: mint, owner, amount at 64, delegate at 72, close authority at 129.
    if (now && now.length >= 165 && [[32, 64], [72, 108], [129, 165]].some(([a, b]) => !was.subarray(a, b).equals(now.subarray(a, b)))) throw refuse("hand over control of a token account");
    const mint = getBase58Decoder().decode(was.subarray(0, 32));
    const gone = was.readBigUInt64LE(64) - (now && now.length >= 165 ? now.readBigUInt64LE(64) : 0n);
    lost.set(mint, (lost.get(mint) ?? 0n) + gone);
  });
  for (const [mint, gone] of lost) {
    const allowed = mint === USDC ? BigInt(Math.round((may.usd + 0.01) * 1e6)) : mint === may.token?.mint ? may.token.raw : 0n;
    if (gone > allowed) throw refuse("take more than was asked");
  }
}

/** What a fee top-up turns into SOL, which is about the least Jupiter will pay the network fee for itself. */
export const TOP_UP_USD = 10;
const ORDER = "https://api.jup.ag/swap/v2";

/**
 * Lets a wallet be funded with USDC alone: when it has too little SOL for fees and accounts, $10 of its USDC is swapped into SOL through Jupiter, which pays that swap's own fee
 * when the wallet can't. The transaction is not signed if it takes more than the $10. A top-up that fails changes nothing: the trade then says what it needs.
 */
export async function keepSolForFees(wallet: AgentWallet, min: number, deps: AgentWalletDeps): Promise<void> {
  const have = await holdingsOf(wallet.address, deps);
  if (have.sol >= min || have.usdc < TOP_UP_USD || TOP_UP_USD > wallet.maxOrderUsd) return;
  const slot = await deps.stores.agentWallets.reserve({ accountId: wallet.accountId, agentId: wallet.agentId, at: deps.now(), kind: "buy", mint: SOL_MINT, symbol: "SOL (fees)", usd: TOP_UP_USD }, wallet.maxDayUsd);
  if (!slot.ok) return;
  try {
    const key = process.env.JUPITER_API_KEY;
    const headers: Record<string, string> = key ? { "x-api-key": key } : {};
    const res = await deps.fetch(`${ORDER}/order?inputMint=${USDC}&outputMint=${SOL_MINT}&amount=${TOP_UP_USD * 1e6}&taker=${wallet.address}`, { headers, signal: AbortSignal.timeout(10_000) });
    const order = res.ok ? ((await res.json()) as { transaction?: string; requestId?: string }) : null;
    if (!order?.transaction || !order.requestId) throw new Error("Jupiter gave no order");
    await spendsAtMost(order.transaction, wallet.address, { usd: TOP_UP_USD }, deps);
    const signedTransaction = await deps.sign(wallet.walletId, order.transaction);
    const done = await deps.fetch(`${ORDER}/execute`, { method: "POST", headers: { ...headers, "content-type": "application/json" }, body: JSON.stringify({ signedTransaction, requestId: order.requestId }), signal: AbortSignal.timeout(30_000) });
    const out = done.ok ? ((await done.json()) as { status?: string; signature?: string }) : null;
    if (out?.status !== "Success") throw new Error("Jupiter did not complete the swap");
    await deps.stores.agentWallets.finish(slot.id, { status: "done", ...(out.signature ? { signature: out.signature } : {}) });
  } catch (e) {
    await deps.stores.agentWallets.finish(slot.id, { status: "failed", error: e instanceof Error ? e.message.slice(0, 300) : "unknown error" });
  }
}

export interface TradeRequest {
  accountId: string;
  agentId: string;
  side: "buy" | "sell";
  mint: string;
  symbol: string;
  /** Dollars of USDC to spend, for a buy. */
  usd?: number;
  /** How much of the holding to sell, 1 to 100. */
  percent?: number;
  /** What the person wrote, kept in the journal as the reason. */
  asked: string;
}

export interface TradeDone {
  side: "buy" | "sell";
  symbol: string;
  usd: number;
  tokens: number;
  signature: string;
  confirmed: boolean;
  feeSol: number | null;
  impactPct: number;
}

/** Buys a token with the wallet's USDC, or sells one back into USDC, and writes it in the journal. */
export async function tradeSpot(req: TradeRequest, deps = liveDeps()): Promise<TradeDone> {
  const { stores } = deps;
  const wallet = await stores.agentWallets.get(req.accountId, req.agentId);
  if (!wallet) throw new WalletError("This CoTrader has no wallet yet. Create one on the Agents screen.");
  if (wallet.stopped) throw new WalletError("Trading is stopped for this wallet. Turn it back on on the Agents screen.");
  if (req.mint === USDC || req.mint === SOL_MINT) throw new WalletError("SOL and USDC are what the wallet trades with. Choose another token.");
  await keepSolForFees(wallet, MIN_SOL, deps);
  const have = await holdingsOf(wallet.address, deps);
  if (have.sol < MIN_SOL) throw new WalletError(`The wallet needs at least ${MIN_SOL} SOL for network fees.`);

  let amount: string;
  let usd = 0;
  if (req.side === "buy") {
    usd = Math.round((req.usd ?? 0) * 100) / 100;
    if (!(usd >= 1)) throw new WalletError("The smallest buy is $1.");
    if (usd > wallet.maxOrderUsd) throw new WalletError(`That is over this wallet's limit of $${wallet.maxOrderUsd} an order.`);
    if (usd > have.usdc + 1e-9) throw new WalletError(`The wallet holds $${have.usdc.toFixed(2)} USDC, which is not enough.`);
    if (await deps.dangerous(req.mint)) throw new WalletError("This coin can be frozen or taken from holders, so the wallet does not buy it.");
    amount = String(Math.round(usd * 1e6));
  } else {
    const held = have.tokens.find((t) => t.mint === req.mint);
    if (!held) throw new WalletError(`The wallet holds no ${req.symbol}.`);
    const percent = req.percent ?? 100;
    if (!(percent > 0 && percent <= 100)) throw new WalletError("Say how much to sell, from 1 to 100 percent.");
    amount = String(percent === 100 ? BigInt(held.raw) : (BigInt(held.raw) * BigInt(Math.round(percent * 100))) / 10_000n);
  }

  const slot = await stores.agentWallets.reserve({ accountId: req.accountId, agentId: req.agentId, at: deps.now(), kind: req.side, mint: req.mint, symbol: req.symbol, usd }, wallet.maxDayUsd);
  if (!slot.ok) throw new WalletError(slot.why === "day" ? `That would pass this wallet's limit of $${wallet.maxDayUsd} a day.` : "Another trade from this wallet is still being made. Try again in a moment.");

  let left: string | null = null;
  try {
    const url = `${JUPITER}/quote?inputMint=${req.side === "buy" ? USDC : req.mint}&outputMint=${req.side === "buy" ? req.mint : USDC}&amount=${amount}&slippageBps=${SLIPPAGE_BPS}`;
    const quoted = await deps.fetch(url, { signal: AbortSignal.timeout(10_000) });
    if (!quoted.ok) throw new WalletError("There is no route to swap this token right now.");
    const quote = (await quoted.json()) as { outAmount?: string; priceImpactPct?: string; routePlan?: unknown[] };
    if (!quote.routePlan?.length || !quote.outAmount) throw new WalletError("There is no route to swap this token right now.");
    const impactPct = Math.abs(Number(quote.priceImpactPct ?? 0)) * 100;
    if (impactPct >= HIGH_IMPACT_PCT) throw new WalletError(`This swap would move the price ${impactPct.toFixed(1)}%, so it was not made.`);
    const built = await deps.fetch(`${JUPITER}/swap`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ quoteResponse: quote, userPublicKey: wallet.address, wrapAndUnwrapSol: true, dynamicComputeUnitLimit: true, prioritizationFeeLamports: { priorityLevelWithMaxLamports: { maxLamports: 500_000, priorityLevel: "high" } } }), signal: AbortSignal.timeout(15_000) });
    const swap = built.ok ? ((await built.json()) as { swapTransaction?: string; simulationError?: unknown }) : null;
    if (!swap?.swapTransaction || swap.simulationError) throw new WalletError("The swap couldn't be prepared. Try again.");

    await spendsAtMost(swap.swapTransaction, wallet.address, req.side === "buy" ? { usd } : { usd: 0, token: { mint: req.mint, raw: BigInt(amount) } }, deps);
    const sent = await signAndSend(wallet.walletId, swap.swapTransaction, deps, async (signature) => {
      left = signature;
      await stores.agentWallets.finish(slot.id, { signature, impactPct });
    });
    const outcome = sent.confirmed ? await outcomeOf(sent.signature, wallet.address, deps) : null;
    const got = outcome ? Math.abs(outcome.change(req.side === "buy" ? req.mint : USDC)) : 0;
    const gave = outcome ? Math.abs(outcome.change(req.side === "buy" ? USDC : req.mint)) : 0;
    const dollars = req.side === "buy" ? usd : got || Number(quote.outAmount) / 1e6;
    const tokens = req.side === "buy" ? got : gave;
    const feeSol = outcome?.feeSol ?? null;
    await stores.agentWallets.finish(slot.id, { usd: dollars, tokens, status: sent.confirmed ? "done" : "sent", feeSol: feeSol ?? undefined });
    await keep(req, { usd: dollars, feeSol, impactPct, signature: sent.signature, confirmed: sent.confirmed }, deps);
    return { side: req.side, symbol: req.symbol, usd: dollars, tokens, signature: sent.signature, confirmed: sent.confirmed, feeSol, impactPct };
  } catch (e) {
    // Once it has left, a later error does not mean it did not happen: it stays counted against the day, unless Solana said it failed.
    const failed = !left || e instanceof WalletError;
    const message = e instanceof Error ? e.message : "unknown error";
    await stores.agentWallets.finish(slot.id, { status: failed ? "failed" : "sent", error: message.slice(0, 300) });
    if (e instanceof WalletError) throw e;
    console.error("agent wallet: trade failed:", message);
    throw new WalletError(left ? "The trade was sent but couldn't be checked. Look at the wallet before trying again." : "The trade didn't go through.");
  }
}

/** The journal's line for a trade: what, for how much, what it cost, and where to check it. Not being able to write it never undoes the trade. */
async function keep(req: TradeRequest, done: { usd: number; feeSol: number | null; impactPct: number; signature: string; confirmed: boolean }, deps: AgentWalletDeps) {
  const key = `wallet:${done.signature}`;
  const what = `${req.side === "buy" ? "Bought" : "Sold"} $${done.usd.toFixed(2)} of ${req.symbol} with real USDC`;
  const cost = `${done.feeSol === null ? "fee not read" : `network fee ${done.feeSol} SOL`}, price impact ${done.impactPct.toFixed(2)}%`;
  try {
    await deps.stores.journal.add([{ accountId: req.accountId, agentId: req.agentId, kind: "spot", subject: req.mint, chain: "solana", symbol: req.symbol, direction: req.side === "buy" ? 1 : -1, action: req.side, summary: `${what} (${cost}${done.confirmed ? "" : ", not yet confirmed"}). Transaction ${done.signature}`, sizeUsd: done.usd, leverage: null, reason: `Asked in chat: ${req.asked}`.slice(0, 500), key, looked: [], informed: false, createdAt: deps.now() }]);
    await deps.stores.journal.answer(req.accountId, req.agentId, key, "taken");
  } catch (e) {
    console.error("agent wallet: the journal couldn't be written:", e instanceof Error ? e.message : "unknown error");
  }
}

/** Sends USDC or SOL from the CoTrader's wallet to one of the person's own wallets. Works while trading is stopped. */
export async function withdraw(accountId: string, agentId: string, asset: "usdc" | "sol", to: string, deps = liveDeps()): Promise<{ signature: string; amount: number }> {
  const { stores } = deps;
  const wallet = await stores.agentWallets.get(accountId, agentId);
  if (!wallet) throw new WalletError("This CoTrader has no wallet.");
  const did = await stores.accounts.didOf(accountId);
  const mine = (await stores.agentWallets.all(accountId)).map((w) => w.address);
  if (!did || mine.includes(to) || !(await deps.ownWallets(did)).includes(to)) throw new WalletError("Money can only be withdrawn to your own wallet.");
  const have = await holdingsOf(wallet.address, deps);
  const owner = address(wallet.address);
  const signer = createNoopSigner(owner);
  let amount: number;
  const instructions: Instruction[] = [];
  if (asset === "usdc") {
    amount = have.usdc;
    if (!(amount > 0)) throw new WalletError("There is no USDC to withdraw.");
    if (have.sol < MIN_SOL) throw new WalletError(`The wallet needs at least ${MIN_SOL} SOL for network fees.`);
    const [source] = await findAssociatedTokenPda({ owner, mint: USDC_MINT, tokenProgram: TOKEN_PROGRAM_ADDRESS });
    const [destination] = await findAssociatedTokenPda({ owner: address(to), mint: USDC_MINT, tokenProgram: TOKEN_PROGRAM_ADDRESS });
    instructions.push(await createAtaIfMissing(owner, address(to), USDC_MINT), getTransferCheckedInstruction({ source, mint: USDC_MINT, destination, authority: signer, amount: BigInt(Math.round(amount * 1e6)), decimals: 6 }));
  } else {
    // Everything but the fee of this transaction; with tokens still held, enough is left to move them.
    const keepBack = have.tokens.length > 0 || have.usdc > 0 ? MIN_SOL : 0.000005;
    const lamports = BigInt(Math.floor((have.sol - keepBack) * 1e9));
    if (lamports <= 0n) throw new WalletError("There is no SOL to withdraw.");
    amount = Number(lamports) / 1e9;
    instructions.push(getTransferSolInstruction({ source: signer, destination: address(to), amount: lamports }));
  }
  const slot = await stores.agentWallets.reserve({ accountId, agentId, at: deps.now(), kind: "withdraw", mint: asset === "usdc" ? USDC : SOL_MINT, symbol: asset.toUpperCase(), usd: asset === "usdc" ? amount : 0 }, wallet.maxDayUsd);
  if (!slot.ok) throw new WalletError("Another trade from this wallet is still being made. Try again in a moment.");
  let left = false;
  try {
    const latest = (await deps.rpc<{ value: { blockhash: string; lastValidBlockHeight: number } }>("getLatestBlockhash", [{ commitment: "confirmed" }])).value;
    const message = pipe(createTransactionMessage({ version: 0 }), (m) => setTransactionMessageFeePayer(owner, m), (m) => setTransactionMessageLifetimeUsingBlockhash({ blockhash: latest.blockhash as Blockhash, lastValidBlockHeight: BigInt(latest.lastValidBlockHeight) }, m), (m) => appendTransactionMessageInstructions(instructions, m));
    const sent = await signAndSend(wallet.walletId, getBase64EncodedWireTransaction(compileTransaction(message)), deps, async (signature) => {
      left = true;
      await stores.agentWallets.finish(slot.id, { signature });
    });
    await stores.agentWallets.finish(slot.id, { tokens: amount, status: sent.confirmed ? "done" : "sent" });
    return { signature: sent.signature, amount };
  } catch (e) {
    await stores.agentWallets.finish(slot.id, { status: left && !(e instanceof WalletError) ? "sent" : "failed", error: (e instanceof Error ? e.message : "unknown error").slice(0, 300) });
    throw e instanceof WalletError ? e : new WalletError("The withdrawal didn't go through.");
  }
}

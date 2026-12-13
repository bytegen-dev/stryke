import { createHash } from "node:crypto";
import { getCreateAccountInstruction } from "@solana-program/system";
import { ASSOCIATED_TOKEN_PROGRAM_ADDRESS, findAssociatedTokenPda, getCreateAssociatedTokenIdempotentInstruction, getInitializeMint2Instruction, getMintSize, getMintToInstruction, TOKEN_PROGRAM_ADDRESS } from "@solana-program/token";
import {
  address,
  appendTransactionMessageInstructions,
  createKeyPairSignerFromPrivateKeyBytes,
  createTransactionMessage,
  getAddressEncoder,
  getBase58Decoder,
  getBase64EncodedWireTransaction,
  getProgramDerivedAddress,
  getSignatureFromTransaction,
  getUtf8Encoder,
  pipe,
  setTransactionMessageFeePayerSigner,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransactionMessageWithSigners,
  type Address,
  type Instruction,
  type KeyPairSigner,
  type Rpc,
  type SolanaRpcApi,
} from "@solana/kit";
import { getMarketDecoder, MARKET_DISCRIMINATOR, type Market } from "../predict/generated/accounts/market";
import { getDepositLiquidityInstructionAsync } from "../predict/generated/instructions/depositLiquidity";
import { getInitializeMarketInstructionAsync } from "../predict/generated/instructions/initializeMarket";
import { findMarketPda } from "../predict/generated/pdas/market";
import { findNoMintPda } from "../predict/generated/pdas/noMint";
import { findYesMintPda } from "../predict/generated/pdas/yesMint";
import { FIXED_ONE, POLY_ID_BASE, POOL_SEED_PUSD, PUSD_UNIT } from "../predict/program.ts";
import { priceYes } from "../predict/pmamm.ts";
import type { PredictMarket } from "../predict/markets.ts";

export type Chain = Rpc<SolanaRpcApi>;

const METADATA_PROGRAM = address("metaqbxxUerdq28cj1RbAWkYQm3ybzjb6a8bt518x1s");

/** The relayer key (PAPER_RELAYER_SEED): it makes the pUSD token and the markets and pays their fees. Null when the server has none. */
export async function relayerFromEnv(): Promise<KeyPairSigner | null> {
  const seed = process.env.PAPER_RELAYER_SEED ? Buffer.from(process.env.PAPER_RELAYER_SEED.trim(), "base64") : null;
  if (!seed || seed.length !== 32) return null;
  return createKeyPairSignerFromPrivateKeyBytes(new Uint8Array(seed), true);
}

/** The pUSD token is made from the relayer's key, so its address is the same every time and nothing has to be stored: a key derived from the relayer's own seed and a name. */
export async function pusdSigner(relayer: KeyPairSigner, seedBytes: Uint8Array): Promise<KeyPairSigner> {
  void relayer;
  const derived = createHash("sha256").update(Buffer.from(seedBytes)).update("stryke-pusd-mint-v1").digest();
  return createKeyPairSignerFromPrivateKeyBytes(new Uint8Array(derived), true);
}

/** Signs with the given signers, sends, and waits until the network has taken the transaction (or says what went wrong). */
export async function sendTx(rpc: Chain, payer: KeyPairSigner, instructions: Instruction[]): Promise<string> {
  const { value: latest } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
  const message = pipe(
    createTransactionMessage({ version: 0 }),
    (m) => setTransactionMessageFeePayerSigner(payer, m),
    (m) => setTransactionMessageLifetimeUsingBlockhash(latest, m),
    (m) => appendTransactionMessageInstructions(instructions, m),
  );
  const signed = await signTransactionMessageWithSigners(message);
  const signature = getSignatureFromTransaction(signed);
  try {
    await rpc.sendTransaction(getBase64EncodedWireTransaction(signed), { encoding: "base64", preflightCommitment: "confirmed" }).send();
  } catch (e) {
    // A refused simulation says why in its program log, which the error's own message leaves out.
    const logs = (e as { cause?: { context?: { logs?: string[]; err?: unknown } }; context?: { logs?: string[] } }).cause?.context?.logs ?? (e as { context?: { logs?: string[] } }).context?.logs;
    if (logs?.length) throw new Error(`${e instanceof Error ? e.message : "The transaction was refused"}: ${logs.slice(-6).join(" | ")}`);
    throw e;
  }
  for (let i = 0; i < 40; i++) {
    const { value } = await rpc.getSignatureStatuses([signature]).send();
    const s = value[0];
    if (s?.err) throw new Error(`The transaction failed: ${JSON.stringify(s.err, (_, v) => (typeof v === "bigint" ? v.toString() : v))}`);
    if (s && (s.confirmationStatus === "confirmed" || s.confirmationStatus === "finalized")) return signature;
    await new Promise((r) => setTimeout(r, 800));
  }
  throw new Error("The transaction was not confirmed in time.");
}

const ata = async (owner: Address, mint: Address) => (await findAssociatedTokenPda({ owner, mint, tokenProgram: TOKEN_PROGRAM_ADDRESS }))[0];

/** Makes the pUSD token if it is not there yet (6 decimals, the relayer can mint it). */
export async function ensureMint(rpc: Chain, relayer: KeyPairSigner, mint: KeyPairSigner): Promise<void> {
  const info = await rpc.getAccountInfo(mint.address, { encoding: "base64", commitment: "confirmed" }).send();
  if (info.value) return;
  const space = BigInt(getMintSize());
  const lamports = await rpc.getMinimumBalanceForRentExemption(space).send();
  await sendTx(rpc, relayer, [
    getCreateAccountInstruction({ payer: relayer, newAccount: mint, lamports, space, programAddress: TOKEN_PROGRAM_ADDRESS }),
    getInitializeMint2Instruction({ mint: mint.address, decimals: 6, mintAuthority: relayer.address }),
  ]);
}

/** Mints pUSD (dollars) to a wallet's token account, making the account first if it is not there. */
export async function mintPusd(rpc: Chain, relayer: KeyPairSigner, mint: Address, wallet: Address, dollars: number): Promise<string> {
  const to = await ata(wallet, mint);
  return sendTx(rpc, relayer, [
    getCreateAssociatedTokenIdempotentInstruction({ payer: relayer, ata: to, owner: wallet, mint }),
    getMintToInstruction({ mint, token: to, mintAuthority: relayer, amount: BigInt(Math.round(dollars * PUSD_UNIT)) }),
  ]);
}

/** A wallet's pUSD, in dollars. */
export async function pusdBalance(rpc: Chain, mint: Address, wallet: Address): Promise<number> {
  const to = await ata(wallet, mint);
  const r = await rpc.getTokenAccountBalance(to, { commitment: "confirmed" }).send().catch(() => null);
  return r ? Number(r.value.amount) / PUSD_UNIT : 0;
}

const metadataPda = async (mint: Address) => (await getProgramDerivedAddress({ programAddress: METADATA_PROGRAM, seeds: [getUtf8Encoder().encode("metadata"), getAddressEncoder().encode(METADATA_PROGRAM), getAddressEncoder().encode(mint)] }))[0];

/** The id a definition's market has on the program. */

/** Opens one market (if it is not there) and puts the pool's first dollars in. */
export async function ensureMarket(rpc: Chain, relayer: KeyPairSigner, mint: Address, def: { question: string; end: number; chance: number }, marketId: bigint): Promise<"made" | "there"> {
  const [market] = await findMarketPda({ marketId });
  const exists = await rpc.getAccountInfo(market, { encoding: "base64", commitment: "confirmed" }).send();
  const funded = exists.value ? (await readMarketAccount(rpc, market))?.totalLpShares : 0n;
  if (exists.value && funded) return "there";
  if (!exists.value) {
  const create = await getInitializeMarketInstructionAsync({
    authority: relayer,
    collateralMint: mint,
    // The two token mints are made by the program at addresses it derives from the market; the metadata accounts are Metaplex's, at addresses derived from those mints.
    yesMetadata: await metadataPda((await findYesMintPda({ market }))[0]),
    noMetadata: await metadataPda((await findNoMintPda({ market }))[0]),
    marketId,
    endTs: BigInt(def.end),
    name: def.question.slice(0, 64),
    // The pool's reserves have to fit in what it is seeded with, which they do not at the very ends: keep the opening price between 8% and 92%.
    initialPriceBps: Math.round(Math.min(0.92, Math.max(0.08, def.chance)) * 10_000),
  });
  await sendTx(rpc, relayer, [create]);
  }
  const created = await readMarketAccount(rpc, market);
  if (!created) throw new Error("The market was not made.");
  const amount = BigInt(POOL_SEED_PUSD * PUSD_UNIT);
  const price = Math.min(0.92, Math.max(0.08, def.chance));
  const userCollateral = await ata(relayer.address, mint);
  const userYes = await ata(relayer.address, created.yesMint);
  const userNo = await ata(relayer.address, created.noMint);
  const deposit = await getDepositLiquidityInstructionAsync({ signer: relayer, market, collateralMint: mint, yesMint: created.yesMint, noMint: created.noMint, vault: created.vault, poolYes: created.poolYes, poolNo: created.poolNo, userCollateral, userYes, userNo, amount, budgetUsdc: budgetFor(amount, price) });
  await sendTx(rpc, relayer, [
    getCreateAssociatedTokenIdempotentInstruction({ payer: relayer, ata: userCollateral, owner: relayer.address, mint }),
    getMintToInstruction({ mint, token: userCollateral, mintAuthority: relayer, amount }),
    getCreateAssociatedTokenIdempotentInstruction({ payer: relayer, ata: userYes, owner: relayer.address, mint: created.yesMint }),
    getCreateAssociatedTokenIdempotentInstruction({ payer: relayer, ata: userNo, owner: relayer.address, mint: created.noMint }),
    deposit,
  ]);
  return "made";
}

export async function readMarketAccount(rpc: Chain, market: Address): Promise<Market | null> {
  const info = await rpc.getAccountInfo(market, { encoding: "base64", commitment: "confirmed" }).send();
  if (!info.value) return null;
  return getMarketDecoder().decode(Buffer.from(info.value.data[0], "base64"));
}

const SQRT_2PI = Math.sqrt(2 * Math.PI);
const bell = (x: number) => Math.exp(-(x * x) / 2) / SQRT_2PI;
/** The normal curve's running total, by the Abramowitz and Stegun formula (good to about 1e-7). */
function cdf(x: number): number {
  const t = 1 / (1 + 0.2316419 * Math.abs(x));
  const tail = bell(x) * t * (0.31938153 + t * (-0.356563782 + t * (1.781477937 + t * (-1.821255978 + t * 1.330274429))));
  return x >= 0 ? 1 - tail : tail;
}
/** The price's place on the normal curve, found by halving. */
function inverseCdf(p: number): number {
  let lo = -8;
  let hi = 8;
  for (let i = 0; i < 60; i++) {
    const mid = (lo + hi) / 2;
    if (cdf(mid) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

/**
 * The budget to give the program for a pool opened at `price`. The pool's larger reserve at that price is the budget times a factor that grows toward the ends of the range, and the
 * program wants the deposit to cover it, so the budget shrinks as the price leaves the middle. Half of the largest budget that fits is used, for room.
 */
export function budgetFor(amount: bigint, price: number): bigint {
  const u = inverseCdf(price);
  const y = u * price + bell(u);
  const x = y - u;
  const factor = Math.max(x, y);
  // The program sizes the pool so that its value at the opening price is the budget, so the larger reserve is the budget times factor over bell(u).
  return BigInt(Math.floor((Number(amount) * bell(u)) / factor / 2));
}

/** What the program's numbers mean in dollars: they have 48 binary digits after the point, and the token amounts they stand for have six decimals. */
const dollars = (n: bigint) => Number(n) / FIXED_ONE / PUSD_UNIT;

/** The depth the market has at a moment. The program stores its depth per square root of a second: the depth is that times the square root of the seconds left. */
export const depthNow = (m: Market, now: number) => dollars(m.lZero) * Math.sqrt(Math.max(0, Number(m.endTs) - now));

/** One market read from the chain, as the screens use it: the chance, the starting depth and its dates, with the addresses a trade needs. */
export function toPredictMarket(m: Market, address: Address, def: PredictMarket | null, now: number): PredictMarket | null {
  const L = Math.max(1e-9, depthNow(m, Number(m.lastAccrualTs)));
  const yes = dollars(m.reserveYes);
  const no = dollars(m.reserveNo);
  if (!(yes > 0) || !(no > 0)) return null; // no first deposit yet: nothing to trade
  void now;
  return {
    id: String(m.marketId),
    // The chain keeps only the first 64 characters of the question, so the full one comes from where the market was listed.
    question: def?.question ?? Buffer.from(m.name).toString("utf8").replace(/\0+$/, ""),
    subject: def?.subject ?? "Polymarket",
    category: def?.category ?? "other",
    image: def?.image,
    group: def?.group,
    source: def?.source,
    chance: priceYes({ yes, no, L }),
    L0: dollars(m.lZero) * Math.sqrt(Math.max(1, Number(m.endTs) - Number(m.startTs))), // the depth at the start, as the rest of the app reads it
    start: Number(m.startTs),
    end: Number(m.endTs),
    volume: def?.volume ?? 0,
    traders: def?.traders ?? 0,
    rules: def?.rules ?? "",
    winner: m.resolved ? (m.winningSide === 1 ? "yes" : "no") : undefined,
    chain: { address, yesMint: m.yesMint, noMint: m.noMint, vault: m.vault, poolYes: m.poolYes, poolNo: m.poolNo, collateral: m.collateralMint },
  };
}

/** The app's markets on the program: those its relayer made. */
export async function listMarkets(rpc: Chain, relayer: Address, now: number, defs: Map<string, PredictMarket> = new Map()): Promise<PredictMarket[]> {
  const out = await rpc
    .getProgramAccounts(address("8V872cTKfH1gC5zBvQhrQN2DXSmRNokPPjPsBE46MZNj"), {
      encoding: "base64",
      commitment: "confirmed",
      filters: [
        { memcmp: { offset: 0n, bytes: getBase58Decoder().decode(MARKET_DISCRIMINATOR) as never, encoding: "base58" } },
        { memcmp: { offset: 8n, bytes: relayer as never, encoding: "base58" } },
      ],
    })
    .send();
  const list: PredictMarket[] = [];
  for (const row of out) {
    let m: Market;
    try {
      m = getMarketDecoder().decode(Buffer.from(row.account.data[0], "base64"));
    } catch {
      continue; // a market made by an older version of the program
    }
    if (m.marketId < POLY_ID_BASE && !defs.has(String(m.marketId))) continue; // not one of the app's own or Polymarket's
    const made = toPredictMarket(m, row.pubkey, defs.get(String(m.marketId)) ?? null, now);
    if (made) list.push(made);
  }
  return list.sort((a, b) => a.end - b.end || a.id.localeCompare(b.id));
}

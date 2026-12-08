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
import { FIXED_ONE, MARKET_ID_BASE, POOL_SEED_PUSD, PUSD_UNIT } from "../predict/program.ts";
import { PREDICT_DEFS, type PredictDef } from "../predict/defs.ts";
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
export const marketIdOf = (index: number, base: bigint = MARKET_ID_BASE) => base + BigInt(index);

/** Opens one market (if it is not there) and puts the pool's first dollars in. */
export async function ensureMarket(rpc: Chain, relayer: KeyPairSigner, mint: Address, def: PredictDef, index: number, base: bigint = MARKET_ID_BASE): Promise<"made" | "there"> {
  const marketId = marketIdOf(index, base);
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
    initialPriceBps: Math.round(def.chance * 10_000),
  });
  await sendTx(rpc, relayer, [create]);
  }
  const created = await readMarketAccount(rpc, market);
  if (!created) throw new Error("The market was not made.");
  const amount = BigInt(POOL_SEED_PUSD * PUSD_UNIT);
  const userCollateral = await ata(relayer.address, mint);
  const userYes = await ata(relayer.address, created.yesMint);
  const userNo = await ata(relayer.address, created.noMint);
  const deposit = await getDepositLiquidityInstructionAsync({ signer: relayer, market, collateralMint: mint, yesMint: created.yesMint, noMint: created.noMint, vault: created.vault, poolYes: created.poolYes, poolNo: created.poolNo, userCollateral, userYes, userNo, amount, budgetUsdc: amount / 4n });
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

/** What the program's numbers mean in dollars: they have 48 binary digits after the point, and the token amounts they stand for have six decimals. */
const dollars = (n: bigint) => Number(n) / FIXED_ONE / PUSD_UNIT;

/** The depth the market has at a moment. The program stores its depth per square root of a second: the depth is that times the square root of the seconds left. */
export const depthNow = (m: Market, now: number) => dollars(m.lZero) * Math.sqrt(Math.max(0, Number(m.endTs) - now));

/** One market read from the chain, as the screens use it: the chance, the starting depth and its dates, with the addresses a trade needs. */
export function toPredictMarket(m: Market, address: Address, def: PredictDef | null, now: number): PredictMarket | null {
  const L = Math.max(1e-9, depthNow(m, Number(m.lastAccrualTs)));
  const yes = dollars(m.reserveYes);
  const no = dollars(m.reserveNo);
  if (!(yes > 0) || !(no > 0)) return null; // no first deposit yet: nothing to trade
  void now;
  return {
    id: String(m.marketId),
    question: Buffer.from(m.name).toString("utf8").replace(/\0+$/, ""),
    subject: def?.subject ?? "SOL",
    category: def?.category ?? "price",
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
export async function listMarkets(rpc: Chain, relayer: Address, now: number): Promise<PredictMarket[]> {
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
    const index = Number(m.marketId - MARKET_ID_BASE);
    const made = toPredictMarket(m, row.pubkey, PREDICT_DEFS[index] ?? null, now);
    if (made) list.push(made);
  }
  return list.sort((a, b) => a.end - b.end || a.id.localeCompare(b.id));
}

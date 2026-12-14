import { createHash } from "node:crypto";
import { findAssociatedTokenPda } from "@solana-program/token";
import { AccountRole, address, getAddressDecoder, getAddressEncoder, getProgramDerivedAddress, type Address, type Instruction } from "@solana/kit";

/**
 * Live perps on Jupiter's JLP pool (SOL, ETH and BTC), built from the program's on-chain IDL. Nothing here sends anything: it works out the accounts and the bytes of the two
 * requests a wallet signs. Jupiter works in two steps: the wallet signs a request (a PositionRequest account is created), and Jupiter's keeper fills it a moment later at the
 * oracle price. A request that is not filled can be cancelled for a refund.
 *
 * The seeds were checked against positions that exist on-chain; the instruction layouts come from the IDL. Real orders have not been sent from here, which is why live Jupiter
 * trading is offered as experimental and every order is simulated before the wallet is asked to sign.
 */
export const JUPITER_PERPS_PROGRAM = address("PERPHjGBqRHArX4DySjwM6UJHiR3sWAatqfdBS2qQJu");
export const JLP_POOL = address("5BUwFW4nRbftYTDMbgxykoFWqWHPzahFSNAaaaJtVKsq");
export const USDC_MINT = address("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v");
const TOKEN_PROGRAM = address("TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA");
const ATA_PROGRAM = address("ATokenGPvbdGVxr1b2hvZbsiqW5xWH25efTNsLJA8knL");
const SYSTEM_PROGRAM = address("11111111111111111111111111111111");

/** The pool's custodies: one account per token, and the mint it holds. */
export const CUSTODY = {
  SOL: { custody: address("7xS2gz2bTp3fwCC7knJvUWTEU9Tycczu6VhJYKgi1wdz"), mint: address("So11111111111111111111111111111111111111112"), decimals: 9 },
  ETH: { custody: address("AQCGyheWPLeo6Qp9WpYS9m3Qj479t7R636N9ey1rEjEn"), mint: address("7vfCXTUXx5WJV5JADk17DUJ4ksgau7utNKj4b963voxs"), decimals: 8 },
  BTC: { custody: address("5Pv3gM9JrFFH883SWAhvJC9RPYmo8UNxuFtv5bMMALkm"), mint: address("3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh"), decimals: 8 },
  USDC: { custody: address("G18jKKXQwBbrHeiK3C9MRXhkHsLHf7XgCSisykV46EZa"), mint: USDC_MINT, decimals: 6 },
} as const;

export type LiveMarket = "SOL" | "ETH" | "BTC";
export const LIVE_MARKETS: LiveMarket[] = ["SOL", "ETH", "BTC"];
export const isLiveMarket = (m: unknown): m is LiveMarket => m === "SOL" || m === "ETH" || m === "BTC";

/** Sizes and collateral are in USD with 6 decimals, prices too. */
export const USD_UNIT = 1_000_000;

const enc = getAddressEncoder();
const dec = getAddressDecoder();
const readKey = (d: Buffer, at: number): string => dec.decode(d.subarray(at, at + 32));
const utf8 = (s: string) => new TextEncoder().encode(s);
const u64 = (n: bigint) => {
  const b = Buffer.alloc(8);
  b.writeBigUInt64LE(n);
  return b;
};
const option = (n: bigint | null) => (n === null ? Buffer.from([0]) : Buffer.concat([Buffer.from([1]), u64(n)]));
const discriminator = (name: string) => createHash("sha256").update(`global:${name}`).digest().subarray(0, 8);

const SIDE = { long: 1, short: 2 } as const;
export type LiveSide = keyof typeof SIDE;

/** Where each side keeps its collateral: a long in the market's own token, a short in USDC. */
export const collateralFor = (market: LiveMarket, side: LiveSide) => (side === "long" ? CUSTODY[market] : CUSTODY.USDC);

export async function positionAddress(owner: Address, market: LiveMarket, side: LiveSide): Promise<Address> {
  const collateral = collateralFor(market, side);
  const [pda] = await getProgramDerivedAddress({
    programAddress: JUPITER_PERPS_PROGRAM,
    seeds: [utf8("position"), enc.encode(owner), enc.encode(JLP_POOL), enc.encode(CUSTODY[market].custody), enc.encode(collateral.custody), Uint8Array.of(SIDE[side])],
  });
  return pda;
}

/** `kind` 1 is an increase, 2 a decrease. */
export async function requestAddress(position: Address, counter: bigint, kind: 1 | 2): Promise<Address> {
  const [pda] = await getProgramDerivedAddress({ programAddress: JUPITER_PERPS_PROGRAM, seeds: [utf8("position_request"), enc.encode(position), u64(counter), Uint8Array.of(kind)] });
  return pda;
}

const perpetualsAddress = async () => (await getProgramDerivedAddress({ programAddress: JUPITER_PERPS_PROGRAM, seeds: [utf8("perpetuals")] }))[0];
const eventAuthority = async () => (await getProgramDerivedAddress({ programAddress: JUPITER_PERPS_PROGRAM, seeds: [utf8("__event_authority")] }))[0];
const ata = async (owner: Address, mint: Address) => (await findAssociatedTokenPda({ owner, mint, tokenProgram: TOKEN_PROGRAM }))[0];

/** Creates the token account for `mint` if the wallet has none (does nothing when it does). */
export async function createAtaIfMissing(payer: Address, owner: Address, mint: Address): Promise<Instruction> {
  return {
    programAddress: ATA_PROGRAM,
    accounts: [
      { address: payer, role: AccountRole.WRITABLE_SIGNER },
      { address: await ata(owner, mint), role: AccountRole.WRITABLE },
      { address: owner, role: AccountRole.READONLY },
      { address: mint, role: AccountRole.READONLY },
      { address: SYSTEM_PROGRAM, role: AccountRole.READONLY },
      { address: TOKEN_PROGRAM, role: AccountRole.READONLY },
    ],
    data: Uint8Array.of(1),
  };
}

const fixed = (n: number) => BigInt(Math.round(n * USD_UNIT));

/** The worst price an order accepts: a long up to `slippage` above the price, a short down to `slippage` below it. */
export const limitPrice = (price: number, side: LiveSide, opening: boolean, slippage: number) => fixed(price * (side === "long" === opening ? 1 + slippage : 1 - slippage));

export interface OpenArgs {
  owner: Address;
  market: LiveMarket;
  side: LiveSide;
  /** USDC put in as margin. */
  marginUsd: number;
  leverage: number;
  /** The market's price now. */
  price: number;
  /** As a fraction: 0.01 is 1%. */
  slippage: number;
  /** Any number that has not been used for this position before. */
  counter: bigint;
}

/**
 * The instructions of an open order paid in USDC: a short keeps USDC as collateral; a long is swapped by Jupiter into the market's token, and `jupiterMinimumOut` is the least
 * of that token the wallet accepts.
 */
export async function buildOpen(a: OpenArgs): Promise<{ instructions: Instruction[]; position: Address; request: Address }> {
  const collateral = collateralFor(a.market, a.side);
  const position = await positionAddress(a.owner, a.market, a.side);
  const request = await requestAddress(position, a.counter, 1);
  const input = USDC_MINT;
  const swapped = collateral.mint !== input;
  const marginUnits = BigInt(Math.round(a.marginUsd * 1_000_000));
  const minOut = swapped ? BigInt(Math.floor((a.marginUsd / a.price) * (1 - a.slippage) * 10 ** collateral.decimals)) : null;
  const data = Buffer.concat([
    discriminator("create_increase_position_market_request"),
    u64(fixed(a.marginUsd * a.leverage)),
    u64(marginUnits),
    Uint8Array.of(SIDE[a.side]),
    u64(limitPrice(a.price, a.side, true, a.slippage)),
    option(minOut),
    u64(a.counter),
  ]);
  const ix: Instruction = {
    programAddress: JUPITER_PERPS_PROGRAM,
    accounts: [
      { address: a.owner, role: AccountRole.WRITABLE_SIGNER },
      { address: await ata(a.owner, input), role: AccountRole.WRITABLE },
      { address: await perpetualsAddress(), role: AccountRole.READONLY },
      { address: JLP_POOL, role: AccountRole.READONLY },
      { address: position, role: AccountRole.WRITABLE },
      { address: request, role: AccountRole.WRITABLE },
      { address: await ata(request, input), role: AccountRole.WRITABLE },
      { address: CUSTODY[a.market].custody, role: AccountRole.READONLY },
      { address: collateral.custody, role: AccountRole.READONLY },
      { address: input, role: AccountRole.READONLY },
      // No referral: the IDL marks it optional, and Anchor reads the program's own address as "none".
      { address: JUPITER_PERPS_PROGRAM, role: AccountRole.READONLY },
      { address: TOKEN_PROGRAM, role: AccountRole.READONLY },
      { address: ATA_PROGRAM, role: AccountRole.READONLY },
      { address: SYSTEM_PROGRAM, role: AccountRole.READONLY },
      { address: await eventAuthority(), role: AccountRole.READONLY },
      { address: JUPITER_PERPS_PROGRAM, role: AccountRole.READONLY },
    ],
    data,
  };
  return { instructions: [await createAtaIfMissing(a.owner, a.owner, input), ix], position, request };
}

export interface CloseArgs {
  owner: Address;
  market: LiveMarket;
  side: LiveSide;
  /** The position's size in USD, as the program holds it (6 decimals). */
  sizeUsd: bigint;
  price: number;
  slippage: number;
  counter: bigint;
  /** Ask for the proceeds in USDC whatever the collateral is (Jupiter swaps them), taking no less than this many dollars. */
  usdcAtLeast?: number;
}

/** Closes the whole position. What comes back is paid in the position's collateral token: USDC for a short, the market's own token for a long. */
export async function buildClose(a: CloseArgs): Promise<{ instructions: Instruction[]; position: Address; request: Address }> {
  const collateral = collateralFor(a.market, a.side);
  const position = await positionAddress(a.owner, a.market, a.side);
  const request = await requestAddress(position, a.counter, 2);
  const swapped = a.usdcAtLeast !== undefined && collateral.mint !== USDC_MINT;
  const mint = swapped ? USDC_MINT : collateral.mint;
  const data = Buffer.concat([
    discriminator("create_decrease_position_market_request"),
    u64(0n),
    u64(a.sizeUsd),
    u64(limitPrice(a.price, a.side, false, a.slippage)),
    option(swapped ? BigInt(Math.max(1, Math.floor(a.usdcAtLeast! * 1_000_000))) : null),
    Buffer.from([1, 1]),
    u64(a.counter),
  ]);
  const ix: Instruction = {
    programAddress: JUPITER_PERPS_PROGRAM,
    accounts: [
      { address: a.owner, role: AccountRole.WRITABLE_SIGNER },
      { address: await ata(a.owner, mint), role: AccountRole.WRITABLE },
      { address: await perpetualsAddress(), role: AccountRole.READONLY },
      { address: JLP_POOL, role: AccountRole.READONLY },
      { address: position, role: AccountRole.READONLY },
      { address: request, role: AccountRole.WRITABLE },
      { address: await ata(request, mint), role: AccountRole.WRITABLE },
      { address: CUSTODY[a.market].custody, role: AccountRole.READONLY },
      { address: collateral.custody, role: AccountRole.READONLY },
      { address: mint, role: AccountRole.READONLY },
      { address: JUPITER_PERPS_PROGRAM, role: AccountRole.READONLY },
      { address: TOKEN_PROGRAM, role: AccountRole.READONLY },
      { address: ATA_PROGRAM, role: AccountRole.READONLY },
      { address: SYSTEM_PROGRAM, role: AccountRole.READONLY },
      { address: await eventAuthority(), role: AccountRole.READONLY },
      { address: JUPITER_PERPS_PROGRAM, role: AccountRole.READONLY },
    ],
    data,
  };
  return { instructions: [await createAtaIfMissing(a.owner, a.owner, mint), ix], position, request };
}

/** A position as the program holds it, in readable units. */
export interface LivePosition {
  address: string;
  market: LiveMarket;
  side: LiveSide;
  entryPx: number;
  sizeUsd: number;
  collateralUsd: number;
  openedAt: number;
}

const CUSTODY_MARKET = new Map<string, LiveMarket>(LIVE_MARKETS.map((m) => [CUSTODY[m].custody, m]));

/** Reads a Position account's bytes. Anything that is not a position in this pool's three markets gives null. */
export function parsePosition(addressOf: string, data: Uint8Array): LivePosition | null {
  if (data.length < 210) return null;
  const d = Buffer.from(data);
  if (!d.subarray(0, 8).equals(createHash("sha256").update("account:Position").digest().subarray(0, 8))) return null;
  const market = CUSTODY_MARKET.get(readKey(d, 72));
  const side = d[152] === 1 ? "long" : d[152] === 2 ? "short" : null;
  if (!market || !side || readKey(d, 40) !== JLP_POOL) return null;
  return {
    address: addressOf,
    market,
    side,
    entryPx: Number(d.readBigUInt64LE(153)) / USD_UNIT,
    sizeUsd: Number(d.readBigUInt64LE(161)) / USD_UNIT,
    collateralUsd: Number(d.readBigUInt64LE(169)) / USD_UNIT,
    openedAt: Number(d.readBigInt64LE(136)),
  };
}

/** What a position is worth now against the price: its profit or loss in USD, before fees and borrow charges. */
export const unrealizedUsd = (p: Pick<LivePosition, "side" | "entryPx" | "sizeUsd">, price: number): number => (p.entryPx > 0 ? (p.side === "long" ? 1 : -1) * p.sizeUsd * ((price - p.entryPx) / p.entryPx) : 0);

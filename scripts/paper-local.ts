// Tries the demo account program the way the app does, against a local validator, before anything goes to devnet. Run with bun (it reads the app's TypeScript as it is).
//
//   solana-test-validator --reset &
//   solana program deploy anchor/target/deploy/paper_trading.so --program-id anchor/target/deploy/paper_trading-keypair.json --keypair <deployer.json> -u localhost
//   PAPER_PRICE_SIGNER_SEED=<seed from `pnpm paper:key`> bun scripts/paper-local.ts setup <deployer.json>   # once: the program's config (RPC_URL=<devnet address> for a real deployment)
//   PAPER_PRICE_SIGNER_SEED=<same seed>                  bun scripts/paper-local.ts e2e                     # a trader's whole flow (spot, perps, the keeper), and the ways it must fail
//
// The app's own functions build every transaction (src/lib/paper/tx.ts), and this signs them the way a wallet would. RPC_URL changes the validator's address.
import { address, createKeyPairFromPrivateKeyBytes, createKeyPairSignerFromBytes, createSolanaRpc, getAddressFromPublicKey, signBytes, generateKeyPairSigner, getAddressEncoder, getBase64EncodedWireTransaction, getProgramDerivedAddress, getTransactionDecoder, pipe, signTransaction, type KeyPairSigner } from "@solana/kit";
import { readFileSync } from "node:fs";
import { fetchGlobalConfig } from "../src/lib/paper/generated/accounts/globalConfig";
import { getAdminInitConfigInstructionAsync } from "../src/lib/paper/generated/instructions/adminInitConfig";
import { getKeeperSettlePerpInstructionAsync } from "../src/lib/paper/generated/instructions/keeperSettlePerp";
import { buildClosePerpTx, buildOpenPerpTx, buildResetTx, buildSetExitsTx, buildTradeTx, perpQuoteArgs } from "../src/lib/paper/tx";
import { readPaperAccount } from "../src/lib/paper/account";
import { tokenKey } from "../src/lib/paper/book";
import { ed25519Instruction } from "../src/lib/paper/ed25519";
import { buildPerpMessage, buildSpotMessage, type PaperSide, type PerpPriceAction } from "../src/lib/paper/message";
import { DEMO_DECIMALS, PAPER_PROGRAM_ID, PRICE_SCALE, STARTING_BALANCE, USD_UNIT } from "../src/lib/paper/program";
import type { SignedPerpPrice, SignedPrice } from "../src/lib/paper/signedPrice";
import { buyCost, tokensForSpend } from "../src/lib/paper/trade";
import type { ChainId } from "../src/lib/chain/chains";
import { appendTransactionMessageInstructions, compileTransaction, createTransactionMessage, setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash } from "@solana/kit";

const RPC_URL = process.env.RPC_URL ?? "http://127.0.0.1:8899";
const SOL = 1_000_000_000n;
const USD = BigInt(USD_UNIT);
// The e2e run uses a relayer with a well-known key, so it only ever runs against a chain on this machine. (`setup` makes the program's config and uses no such key: it is also how a real deployment is set up.)
const local = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\/?$/.test(RPC_URL);
const rpc = createSolanaRpc(RPC_URL);

// The app reads the chain through its own route; here that path is the local validator.
const realFetch = globalThis.fetch;
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) => realFetch(typeof input === "string" && input.startsWith("/api/paper/rpc") ? RPC_URL : input, init)) as typeof fetch;

// The key that signs prices, made here with the platform's own crypto (the server's `signer.ts` does the same with Node's, and its tests check the signatures).
interface PriceSigner {
  address: string;
  sign(message: Uint8Array): Promise<Uint8Array>;
}
async function signerFromSeed(seedBase64: string | undefined): Promise<PriceSigner> {
  const bytes = seedBase64 ? Buffer.from(seedBase64.trim(), "base64") : null;
  if (!bytes || bytes.length !== 32) throw new Error("Set PAPER_PRICE_SIGNER_SEED to a seed from `pnpm paper:key`.");
  const keyPair = await createKeyPairFromPrivateKeyBytes(new Uint8Array(bytes), true);
  return { address: await getAddressFromPublicKey(keyPair.publicKey), sign: async (m) => new Uint8Array(await signBytes(keyPair.privateKey, m)) };
}
const priceSigner = await signerFromSeed(process.env.PAPER_PRICE_SIGNER_SEED);

async function send(wire: string): Promise<void> {
  const signature = await rpc.sendTransaction(wire as never, { encoding: "base64", preflightCommitment: "confirmed" }).send();
  for (let i = 0; i < 40; i++) {
    const { value } = await rpc.getSignatureStatuses([signature]).send();
    const s = value[0];
    if (s?.err) throw new Error(`failed on chain: ${JSON.stringify(s.err, (_, v) => (typeof v === "bigint" ? Number(v) : v))}`);
    if (s?.confirmationStatus === "confirmed" || s?.confirmationStatus === "finalized") return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("not confirmed in time");
}

/** What a wallet does with the bytes the app gives it: fill in its signature and send. */
async function walletSends(txBytes: Uint8Array, wallet: KeyPairSigner): Promise<void> {
  const signed = await signTransaction([wallet.keyPair], getTransactionDecoder().decode(txBytes));
  await send(getBase64EncodedWireTransaction(signed));
}

async function airdrop(to: string, sol: bigint) {
  await rpc.requestAirdrop(address(to), (sol * SOL) as never, { commitment: "confirmed" }).send();
  for (let i = 0; i < 40; i++) {
    const { value } = await rpc.getBalance(address(to), { commitment: "confirmed" }).send();
    if (value > 0n) return;
    await new Promise((r) => setTimeout(r, 250));
  }
}

/** A spot price signed the way the server does it, with the choices a test needs to get wrong. `token` is the program's key for it. */
async function priceFor(o: { token: string; chain?: ChainId; side: PaperSide; trader: string; tradeNumber: bigint; usd: number; decimals: number; expiresIn?: number; signedBy?: PriceSigner }): Promise<SignedPrice> {
  const signer = o.signedBy ?? priceSigner;
  const price = BigInt(Math.round(o.usd * PRICE_SCALE));
  const expiresAt = BigInt(Math.floor(Date.now() / 1000) + (o.expiresIn ?? 60));
  const message = buildSpotMessage({ programId: PAPER_PROGRAM_ID, trader: o.trader, token: o.token, side: o.side, decimals: o.decimals, price, tradeNumber: o.tradeNumber, expiresAt });
  return { token: o.token, chain: o.chain ?? "solana", key: o.token, decimals: o.decimals, price, expiresAt: Number(expiresAt), signer: signer.address, signature: await signer.sign(message), message };
}

/** A perps price signed the way the server does it: one price for fill, mark and oracle, BTC's limits, and no funding unless asked. */
async function perpFor(o: { action: PerpPriceAction; trader: string; number: bigint; px: number; funding?: number }): Promise<SignedPerpPrice> {
  const px = BigInt(Math.round(o.px * PRICE_SCALE));
  const fundingHourly = BigInt(Math.round((o.funding ?? 0) * PRICE_SCALE));
  const expiresAt = BigInt(Math.floor(Date.now() / 1000) + 60);
  const fields = { market: "BTC", action: o.action, fillPx: px, markPx: px, oraclePx: px, fundingHourly, maxLeverage: 40, szDecimals: 5, feePpm: 450 };
  const message = buildPerpMessage({ ...fields, programId: PAPER_PROGRAM_ID, trader: o.trader, number: o.number, expiresAt });
  return { ...fields, expiresAt: Number(expiresAt), signer: priceSigner.address, signature: await priceSigner.sign(message), message };
}

let passed = 0;
function ok(what: string) {
  passed++;
  console.log(`  ok  ${what}`);
}
function check(condition: boolean, what: string) {
  if (!condition) throw new Error(`FAILED: ${what}`);
  ok(what);
}
/** Everything an error says, including the cause and the program's log lines that the RPC client keeps in its context. */
function describe(e: unknown): string {
  const out: string[] = [];
  for (let x = e as { message?: string; context?: unknown; cause?: unknown } | undefined, i = 0; x && i < 4; x = x.cause as typeof x, i++) {
    out.push(String(x.message ?? ""));
    if (x.context) out.push(JSON.stringify(x.context, (_, v) => (typeof v === "bigint" ? Number(v) : v)));
  }
  return out.join(" | ");
}
async function mustFail(what: string, run: () => Promise<void>, pattern: RegExp) {
  try {
    await run();
  } catch (e) {
    const m = describe(e);
    if (pattern.test(m)) return ok(what);
    throw new Error(`FAILED: ${what}: it failed, but not as expected: ${m}`);
  }
  throw new Error(`FAILED: ${what}: it went through`);
}

async function setup(deployerFile: string) {
  const deployer = await createKeyPairSignerFromBytes(Uint8Array.from(JSON.parse(readFileSync(deployerFile, "utf8"))));
  const [programData] = await getProgramDerivedAddress({ programAddress: address("BPFLoaderUpgradeab1e11111111111111111111111"), seeds: [getAddressEncoder().encode(address(PAPER_PROGRAM_ID))] });
  const ix = await getAdminInitConfigInstructionAsync({ authority: deployer, programData, priceSigner: address(priceSigner.address) }, { programAddress: address(PAPER_PROGRAM_ID) });
  const { value: latest } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
  const message = pipe(createTransactionMessage({ version: 0 }), (m) => setTransactionMessageFeePayerSigner(deployer, m), (m) => setTransactionMessageLifetimeUsingBlockhash(latest, m), (m) => appendTransactionMessageInstructions([ix], m));
  const signed = await signTransaction([deployer.keyPair], compileTransaction(message));
  await send(getBase64EncodedWireTransaction(signed));
  console.log(`Config made. Price signer: ${priceSigner.address}`);
}

const read = async (me: string) => (await readPaperAccount(me))!;

async function e2e() {
  // The config must name this seed's key, or no price would be accepted.
  const [configAddress] = await getProgramDerivedAddress({ programAddress: address(PAPER_PROGRAM_ID), seeds: [new TextEncoder().encode("config")] });
  const config = await fetchGlobalConfig(rpc, configAddress);
  check(config.data.priceSigner === priceSigner.address, "the program's price signer is this seed's key");

  const wallet = await generateKeyPairSigner();
  const me = wallet.address;
  await airdrop(me, 5n);
  const mint = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v"; // any address will do: the price is signed for it, and nothing on this chain is read there
  console.log(`Trader ${me}`);
  check((await readPaperAccount(me)) === null, "a new wallet has no demo account");

  // The first buy opens the account in the same transaction: $100 of a token at $0.50 is 200 tokens.
  let price = await priceFor({ token: mint, side: "buy", trader: me, tradeNumber: 0n, usd: 0.5, decimals: 6 });
  const bought = tokensForSpend(100n * USD, price.price, 6);
  await walletSends(await buildTradeTx({ trader: me, side: "buy", amount: bought, price, init: true }), wallet);
  let a = await read(me);
  check(bought === 200_000_000n && a.balance === STARTING_BALANCE - 100n * USD && a.holdings.length === 1 && a.holdings[0].cost === buyCost(bought, price.price, 6), "the first buy opens the account and spends $100 of $10,000");
  check(a.holdings[0].decimals === 6 && a.holdings[0].mint === mint && a.holdings[0].chain === "solana" && Math.abs(a.holdings[0].openedAt - Date.now() / 1000) < 600 && a.tradeCount === 1n, "the holding records the token, its decimals and when it was bought");

  // The same signed price cannot be used again.
  const replay = await buildTradeTx({ trader: me, side: "buy", amount: bought, price });
  await mustFail("a price used twice is refused", () => walletSends(replay, wallet), /6006|0x1776/);

  // A price signed by another key, an expired one, and one changed after signing.
  const stranger = await signerFromSeed(Buffer.alloc(32, 7).toString("base64"));
  const forged = await priceFor({ token: mint, side: "buy", trader: me, tradeNumber: a.tradeCount, usd: 0.0001, decimals: 6, signedBy: stranger });
  await mustFail("a price signed by another key is refused", async () => walletSends(await buildTradeTx({ trader: me, side: "buy", amount: 1_000_000n, price: forged }), wallet), /6005|0x1775/);
  const stale = await priceFor({ token: mint, side: "buy", trader: me, tradeNumber: a.tradeCount, usd: 0.5, decimals: 6, expiresIn: -5 });
  await mustFail("an expired price is refused", async () => walletSends(await buildTradeTx({ trader: me, side: "buy", amount: 1_000_000n, price: stale }), wallet), /6007|0x1777/);
  const real = await priceFor({ token: mint, side: "buy", trader: me, tradeNumber: a.tradeCount, usd: 0.5, decimals: 6 });
  await mustFail("a price changed after signing is refused", async () => walletSends(await buildTradeTx({ trader: me, side: "buy", amount: 1_000_000n, price: { ...real, price: 1n } }), wallet), /6006|0x1776/);

  // Sell half at double the price: 100 tokens for $100, and the rest keeps half the cost.
  price = await priceFor({ token: mint, side: "sell", trader: me, tradeNumber: a.tradeCount, usd: 1, decimals: 6 });
  await walletSends(await buildTradeTx({ trader: me, side: "sell", amount: 100_000_000n, price }), wallet);
  a = await read(me);
  check(a.balance === STARTING_BALANCE && a.holdings[0].amount === 100_000_000n && a.holdings[0].cost === 50n * USD, "a sell of half at $1 brings $100 and the rest keeps half the cost");
  price = await priceFor({ token: mint, side: "sell", trader: me, tradeNumber: a.tradeCount, usd: 1, decimals: 6 });
  await mustFail("selling more than is held is refused", async () => walletSends(await buildTradeTx({ trader: me, side: "sell", amount: 500_000_000n, price }), wallet), /6012|0x177c/);

  // A token on Base trades from the same dollars, and reads back as its chain and address. Its 18 decimals are counted in DEMO_DECIMALS, as the price route does.
  const base = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913";
  const key = tokenKey("base", base);
  price = await priceFor({ token: key, chain: "base", side: "buy", trader: me, tradeNumber: a.tradeCount, usd: 2, decimals: Math.min(18, DEMO_DECIMALS) });
  const tokens = tokensForSpend(100n * USD, price.price, DEMO_DECIMALS);
  await walletSends(await buildTradeTx({ trader: me, side: "buy", amount: tokens, price }), wallet);
  a = await read(me);
  const onBase = a.holdings.find((h) => h.chain === "base");
  check(tokens === 50_000_000n && a.balance === STARTING_BALANCE - 100n * USD && onBase?.mint === base && onBase.decimals === DEMO_DECIMALS, "a Base token bought for $100 is 50 tokens, kept as base and its address");

  // Perps from the same balance: a $100 long on BTC at 5x.
  let perp = await perpFor({ action: "open-long", trader: me, number: a.tradeCount, px: 100_000 });
  await walletSends(await buildOpenPerpTx({ trader: me, side: "long", margin: 100, leverage: 5, price: perp }), wallet);
  a = await read(me);
  let btc = a.perps.find((p) => p.market === "BTC");
  check(Boolean(btc) && btc!.side === "long" && btc!.leverage === 5 && a.balance <= STARTING_BALANCE - 200n * USD, "a perps long takes its margin from the same balance");
  check(Math.abs(btc!.size * 100_000 - 500) < 1, "the position is worth five times the margin");

  perp = await perpFor({ action: "open-short", trader: me, number: a.tradeCount, px: 100_000 });
  await mustFail("a short where a long is open is refused", async () => walletSends(await buildOpenPerpTx({ trader: me, side: "short", margin: 50, leverage: 5, price: perp }), wallet), /6023|0x1787/);

  await walletSends(await buildSetExitsTx({ trader: me, market: "BTC", stopPx: 95_000, trims: [{ px: 110_000, fraction: 0.5 }] }), wallet);
  a = await read(me);
  btc = a.perps.find((p) => p.market === "BTC")!;
  check(btc.stopPx === 95_000 && btc.trims.length === 1 && btc.trims[0].px === 110_000, "a stop and a take profit are set");
  await mustFail("a stop above a long's entry is refused", async () => walletSends(await buildSetExitsTx({ trader: me, market: "BTC", stopPx: 105_000, trims: [] }), wallet), /6025|0x1789/);

  const size = btc.size;
  perp = await perpFor({ action: "close", trader: me, number: a.tradeCount, px: 102_000 });
  await walletSends(await buildClosePerpTx({ trader: me, fraction: 0.5, price: perp }), wallet);
  a = await read(me);
  btc = a.perps.find((p) => p.market === "BTC")!;
  check(Math.abs(btc.size - size / 2) < 1e-6, "closing half leaves half");

  // The keeper (any wallet) settles at a mark under the stop: the position closes.
  const keeper = await generateKeyPairSigner();
  await airdrop(keeper.address, 1n);
  perp = await perpFor({ action: "settle", trader: me, number: a.keeperCount, px: 94_000 });
  const settle = await getKeeperSettlePerpInstructionAsync({ payer: keeper, demoAccount: address(a.address), quote: perpQuoteArgs(perp) }, { programAddress: address(PAPER_PROGRAM_ID) });
  const { value: latest } = await rpc.getLatestBlockhash({ commitment: "confirmed" }).send();
  const msg = pipe(createTransactionMessage({ version: 0 }), (m) => setTransactionMessageFeePayerSigner(keeper, m), (m) => setTransactionMessageLifetimeUsingBlockhash(latest, m), (m) => appendTransactionMessageInstructions([ed25519Instruction(perp), settle], m));
  await send(getBase64EncodedWireTransaction(await signTransaction([keeper.keyPair], compileTransaction(msg))));
  a = await read(me);
  check(!a.perps.some((p) => p.market === "BTC") && a.keeperCount === 1n, "the keeper's settle under the stop closes the position");

  await walletSends(await buildResetTx(me), wallet);
  a = await read(me);
  check(a.balance === STARTING_BALANCE && a.holdings.length === 0 && a.perps.length === 0 && a.resetCount === 1, "starting over gives $10,000 and nothing held or open");
  await claimFlow();
  console.log(`\n${passed} checks passed.`);
}

/** The server's side of a claim of test SOL, with the same functions the route uses: the vault, the approval and the relayer that pays. */
async function claimFlow() {
  // The server's keys and chain, as its environment would set them.
  process.env.PAPER_PRICE_SIGNER_SEED = process.env.PAPER_PRICE_SIGNER_SEED;
  process.env.PAPER_RELAYER_SEED = Buffer.alloc(32, 3).toString("base64");
  process.env.PAPER_RPC_URL = RPC_URL;
  const { claimState, sendClaim, relayer } = await import("../src/lib/paper/relayer");
  const { findVaultPda } = await import("../src/lib/paper/generated/pdas/vault");
  const { CLAIM_LAMPORTS } = await import("../src/lib/paper/relayer");

  const payer = (await relayer())!;
  await airdrop(payer.address, 2n);
  const [vault] = await findVaultPda({ programAddress: address(PAPER_PROGRAM_ID) });
  const vaultBalance = async () => (await rpc.getBalance(vault, { commitment: "confirmed" }).send()).value;
  const stranger = await generateKeyPairSigner();

  check((await claimState(stranger.address)) === "empty", "with nothing in the vault, a claim is not on offer");
  await airdrop(vault, 3n);
  check((await claimState(stranger.address)) === "available", "with test SOL in the vault, a new wallet can claim");

  const before = await vaultBalance();
  await sendClaim(stranger.address);
  const { value: got } = await rpc.getBalance(address(stranger.address), { commitment: "confirmed" }).send();
  check(got === CLAIM_LAMPORTS && before - (await vaultBalance()) === CLAIM_LAMPORTS, "a claim gives a wallet that held nothing 0.05 test SOL from the vault");
  check((await claimState(stranger.address)) === "claimed", "the wallet has now claimed");
  await mustFail("a second claim by the same wallet is refused", () => sendClaim(stranger.address).then(() => undefined), /./);
  check((await rpc.getBalance(address(stranger.address), { commitment: "confirmed" }).send()).value === CLAIM_LAMPORTS, "and gives nothing more");
}

const [mode, arg] = process.argv.slice(2);
if (mode === "setup" && arg) await setup(arg);
else if (mode === "e2e" && !local) throw new Error("`e2e` only runs against a local validator (RPC_URL must be localhost).");
else if (mode === "e2e") await e2e();
else throw new Error("Usage: bun scripts/paper-local.ts setup <deployer.json> | e2e");

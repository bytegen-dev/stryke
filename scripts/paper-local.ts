// Tries the paper trading program the way the app does, against a local validator, before anything goes to devnet. Run with bun (it reads the app's TypeScript as it is).
//
//   solana-test-validator --reset &
//   solana program deploy anchor/target/deploy/paper_trading.so --program-id anchor/target/deploy/paper_trading-keypair.json --keypair <deployer.json> -u localhost
//   PAPER_PRICE_SIGNER_SEED=<seed from `pnpm paper:key`> bun scripts/paper-local.ts setup <deployer.json>   # once: the program's config (RPC_URL=<devnet address> for a real deployment)
//   PAPER_PRICE_SIGNER_SEED=<same seed>                  bun scripts/paper-local.ts e2e                     # a trader's whole flow, and the ways it must fail
//
// The app's own functions build every transaction (src/lib/paper/tx.ts), and this signs them the way a wallet would. RPC_URL changes the validator's address.
import { address, createKeyPairFromPrivateKeyBytes, createKeyPairSignerFromBytes, createSolanaRpc, getAddressFromPublicKey, signBytes, generateKeyPairSigner, getAddressEncoder, getBase64EncodedWireTransaction, getProgramDerivedAddress, getTransactionDecoder, pipe, signTransaction, type KeyPairSigner } from "@solana/kit";
import { readFileSync } from "node:fs";
import { fetchGlobalConfig } from "../src/lib/paper/generated/accounts/globalConfig";
import { getAdminInitConfigInstructionAsync } from "../src/lib/paper/generated/instructions/adminInitConfig";
import { buildInitAccountTx, buildResetTx, buildTradeTx } from "../src/lib/paper/tx";
import { readPaperAccount, PAPER_RPC } from "../src/lib/paper/account";
import { tokenKey, STARTING_BALANCE_USD, type PaperBook } from "../src/lib/paper/book";
import { buildQuoteMessage, type PaperSide } from "../src/lib/paper/message";
import { PAPER_PROGRAM_ID } from "../src/lib/paper/program";
import type { SignedPrice } from "../src/lib/paper/signedPrice";
import { buyCost, sellProceeds, tokensForSpend } from "../src/lib/paper/trade";
import { appendTransactionMessageInstructions, compileTransaction, createTransactionMessage, setTransactionMessageFeePayerSigner, setTransactionMessageLifetimeUsingBlockhash } from "@solana/kit";

const RPC_URL = process.env.RPC_URL ?? "http://127.0.0.1:8899";
const SOL = 1_000_000_000n;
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

/** A price signed the way the server does it, with the choices a test needs to get wrong. */
async function priceFor(o: { mint: string; side: PaperSide; trader: string; tradeNumber: bigint; priceSol: number; decimals: number; expiresIn?: number; signedBy?: PriceSigner; book?: PaperBook }): Promise<SignedPrice> {
  const signer = o.signedBy ?? priceSigner;
  const priceLamports = BigInt(Math.round(o.priceSol * Number(SOL)));
  const expiresAt = BigInt(Math.floor(Date.now() / 1000) + (o.expiresIn ?? 60));
  const book = o.book ?? "sol";
  const message = buildQuoteMessage({ book, programId: PAPER_PROGRAM_ID, trader: o.trader, mint: o.mint, side: o.side, decimals: o.decimals, priceLamports, tradeNumber: o.tradeNumber, expiresAt });
  return { token: o.mint, mint: o.mint, book, decimals: o.decimals, priceLamports, expiresAt: Number(expiresAt), signer: signer.address, signature: await signer.sign(message), message };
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

  check((await readPaperAccount(me)) === null, "a new wallet has no paper account");
  await walletSends(await buildInitAccountTx(me), wallet);
  let a = (await readPaperAccount(me))!;
  check(a.balanceLamports === 100n * SOL && a.lots.length === 0 && a.tradeCount === 0n, "opening an account gives 100 paper SOL");

  // Buy 1 SOL of a token priced at 0.5 SOL: 2 whole tokens.
  let price = await priceFor({ mint, side: "buy", trader: me, tradeNumber: a.tradeCount, priceSol: 0.5, decimals: 6 });
  const bought = tokensForSpend(1n * SOL, price.priceLamports, 6);
  await walletSends(await buildTradeTx({ trader: me, side: "buy", tokenAmount: bought, price }), wallet);
  a = (await readPaperAccount(me))!;
  check(bought === 2_000_000n && a.balanceLamports === 99n * SOL && a.lots.length === 1 && a.lots[0].tokenAmount === 2_000_000n && a.lots[0].costLamports === buyCost(bought, price.priceLamports, 6), "a buy spends 1 paper SOL and opens a lot");
  check(a.lots[0].decimals === 6 && a.lots[0].mint === mint && Math.abs(a.lots[0].openedAt - Date.now() / 1000) < 600 && a.tradeCount === 1n, "the lot records the token, its decimals and when it was bought");

  // The same signed price cannot be used again.
  const replay = await buildTradeTx({ trader: me, side: "buy", tokenAmount: bought, price });
  await mustFail("a price used twice is refused", () => walletSends(replay, wallet), /6006|0x1776/);

  // A price signed by another key, an expired one, and one changed after signing.
  const stranger = await signerFromSeed(Buffer.alloc(32, 7).toString("base64"));
  const forged = await priceFor({ mint, side: "buy", trader: me, tradeNumber: a.tradeCount, priceSol: 0.0001, decimals: 6, signedBy: stranger });
  await mustFail("a price signed by another key is refused", async () => walletSends(await buildTradeTx({ trader: me, side: "buy", tokenAmount: 1_000_000n, price: forged }), wallet), /6005|0x1775/);
  const stale = await priceFor({ mint, side: "buy", trader: me, tradeNumber: a.tradeCount, priceSol: 0.5, decimals: 6, expiresIn: -5 });
  await mustFail("an expired price is refused", async () => walletSends(await buildTradeTx({ trader: me, side: "buy", tokenAmount: 1_000_000n, price: stale }), wallet), /6007|0x1777/);
  const real = await priceFor({ mint, side: "buy", trader: me, tradeNumber: a.tradeCount, priceSol: 0.5, decimals: 6 });
  await mustFail("a price changed after signing is refused", async () => walletSends(await buildTradeTx({ trader: me, side: "buy", tokenAmount: 1_000_000n, price: { ...real, priceLamports: 1n } }), wallet), /6006|0x1776/);

  // Sell half at double the price: 1 token for 1 SOL, and the rest keeps its cost.
  a = (await readPaperAccount(me))!;
  price = await priceFor({ mint, side: "sell", trader: me, tradeNumber: a.tradeCount, priceSol: 1, decimals: 6 });
  await walletSends(await buildTradeTx({ trader: me, side: "sell", tokenAmount: 1_000_000n, price }), wallet);
  a = (await readPaperAccount(me))!;
  check(a.balanceLamports === 99n * SOL + sellProceeds(1_000_000n, price.priceLamports, 6) && a.lots[0].tokenAmount === 1_000_000n && a.lots[0].costLamports === SOL / 2n, "a sell brings 1 paper SOL and the rest of the lot keeps half the cost");
  price = await priceFor({ mint, side: "sell", trader: me, tradeNumber: a.tradeCount, priceSol: 1, decimals: 6 });
  await mustFail("selling more than is held is refused", async () => walletSends(await buildTradeTx({ trader: me, side: "sell", tokenAmount: 5_000_000n, price }), wallet), /6012|0x177c/);

  await walletSends(await buildResetTx(me), wallet);
  a = (await readPaperAccount(me))!;
  check(a.balanceLamports === 100n * SOL && a.lots.length === 0 && a.resetCount === 1, "starting over gives 100 paper SOL and no positions");
  await usdFlow(wallet);
  await claimFlow();
  console.log(`\n${passed} checks passed.`);
}

/** The pUSD account, beside the paper SOL one: opened, a buy and a sell of a Base token in dollars, a price signed for paper SOL refused, and a reset. */
async function usdFlow(wallet: KeyPairSigner) {
  const me = wallet.address;
  const usd = (t: string) => readPaperAccount(t, PAPER_RPC, "usd");
  const base = "0x833589fcd6edb6e08f4c7c32d4f71b54bda02913"; // USDC on Base: any address will do, as for paper SOL
  const key = tokenKey("base", base);
  check((await usd(me)) === null, "a wallet has no pUSD account until it opens one");
  await walletSends(await buildInitAccountTx(me, "usd"), wallet);
  let u = (await usd(me))!;
  check(u.balanceLamports === STARTING_BALANCE_USD && u.book === "usd" && u.lots.length === 0, "opening a pUSD account gives 10,000 pUSD");

  // Buy $100 of a token at $2 (18 decimals): 50 tokens.
  let price = await priceFor({ book: "usd", mint: key, side: "buy", trader: me, tradeNumber: u.tradeCount, priceSol: 2, decimals: 18 });
  const tokens = tokensForSpend(100n * SOL, price.priceLamports, 18);
  await walletSends(await buildTradeTx({ trader: me, side: "buy", tokenAmount: tokens, price }), wallet);
  u = (await usd(me))!;
  check(tokens === 50n * 10n ** 18n && u.balanceLamports === STARTING_BALANCE_USD - 100n * SOL, "a pUSD buy spends $100 for 50 tokens");
  check(u.lots[0].mint === base && u.lots[0].chain === "base" && u.lots[0].decimals === 18, "the lot reads back as the token's chain and address");
  const sol = (await readPaperAccount(me))!;
  check(sol.lots.length === 0 && sol.tradeCount === 4n, "the paper SOL account did not move");

  const wrongBook = await priceFor({ book: "sol", mint: key, side: "buy", trader: me, tradeNumber: u.tradeCount, priceSol: 2, decimals: 18 });
  await mustFail("a price signed for paper SOL is refused in the pUSD account", async () => walletSends(await buildTradeTx({ trader: me, side: "buy", tokenAmount: 10n ** 18n, price: { ...wrongBook, book: "usd" } }), wallet), /6006|0x1776/);

  price = await priceFor({ book: "usd", mint: key, side: "sell", trader: me, tradeNumber: u.tradeCount, priceSol: 3, decimals: 18 });
  await walletSends(await buildTradeTx({ trader: me, side: "sell", tokenAmount: 25n * 10n ** 18n, price }), wallet);
  u = (await usd(me))!;
  check(u.balanceLamports === STARTING_BALANCE_USD - 100n * SOL + 75n * SOL && u.lots[0].costLamports === 50n * SOL, "a pUSD sell of half at $3 brings $75 and the rest keeps half the cost");

  await walletSends(await buildResetTx(me, "usd"), wallet);
  u = (await usd(me))!;
  check(u.balanceLamports === STARTING_BALANCE_USD && u.lots.length === 0 && u.resetCount === 1, "starting the pUSD account over gives 10,000 pUSD and no positions");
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

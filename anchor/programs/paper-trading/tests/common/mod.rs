//! Shared by the test files: a chain with the program on it, helpers to build and send instructions, and the signed price a trade needs.
#![allow(dead_code, unused_imports)]

pub use {
    anchor_lang::{
        prelude::Pubkey,
        solana_program::{bpf_loader_upgradeable, instruction::Instruction, system_program},
        AccountDeserialize, AccountSerialize, InstructionData, ToAccountMetas,
    },
    litesvm::LiteSVM,
    paper_trading::{
        constants::{CLAIM_LAMPORTS, CLAIM_WINDOW_SECS, DAILY_CLAIM_LIMIT, CLAIM_SEED, DEMO_ACCOUNT_SEED, GLOBAL_CONFIG_SEED, MAX_HOLDINGS, MAX_POSITIONS, PRICE_SCALE, STARTING_BALANCE, USD, VAULT_SEED},
        quote::{claim_message, perp_message, spot_message, PerpAction, PerpQuote, Quote, Side},
        state::{ClaimRecord, DemoAccount, GlobalConfig, Holding, PerpPosition, Trim},
    },
    solana_keypair::Keypair,
    solana_signer::Signer,
};
use {
    solana_message::{Message, VersionedMessage},
    solana_transaction::versioned::VersionedTransaction,
};

// Custom errors start at 6000, in the order they are declared in `PaperError`.
pub const NOT_UPGRADE_AUTHORITY: u32 = 6000;
pub const NOT_ADMIN: u32 = 6001;
pub const INVALID_PRICE_SIGNER: u32 = 6002;
pub const QUOTE_MISSING: u32 = 6003;
pub const QUOTE_MALFORMED: u32 = 6004;
pub const QUOTE_WRONG_SIGNER: u32 = 6005;
pub const QUOTE_MISMATCH: u32 = 6006;
pub const QUOTE_EXPIRED: u32 = 6007;
pub const QUOTE_TOO_LONG: u32 = 6008;
pub const INVALID_QUOTE: u32 = 6009;
pub const INVALID_AMOUNT: u32 = 6010;
pub const INSUFFICIENT_BALANCE: u32 = 6011;
pub const INSUFFICIENT_TOKENS: u32 = 6012;
pub const TOO_MANY_HOLDINGS: u32 = 6013;
pub const DECIMALS_MISMATCH: u32 = 6015;
// Anchor's own: an account that does not exist yet.
pub const ACCOUNT_NOT_INITIALIZED: u32 = 3012;
pub const VAULT_TOO_LOW: u32 = 6016;
pub const CLAIM_LIMIT_REACHED: u32 = 6017;
pub const INVALID_RECIPIENT: u32 = 6018;
pub const TOO_MANY_POSITIONS: u32 = 6019;
pub const INVALID_LEVERAGE: u32 = 6020;
pub const BELOW_MINIMUM: u32 = 6021;
pub const POSITION_NOT_FOUND: u32 = 6022;
pub const OPPOSITE_SIDE: u32 = 6023;
pub const LEVERAGE_MISMATCH: u32 = 6024;
pub const INVALID_STOP: u32 = 6025;
pub const INVALID_TRIMS: u32 = 6026;
pub const INVALID_FRACTION: u32 = 6027;
// Anchor's own: a PDA that is not at its seeds.
pub const CONSTRAINT_SEEDS: u32 = 2006;

pub const SOL: u64 = 1_000_000_000;
/// The chain's clock in the tests, in seconds.
pub const NOW: i64 = 1_000_000;

pub struct World {
    pub svm: LiteSVM,
    pub deployer: Keypair,
}

pub fn config_pda() -> Pubkey {
    Pubkey::find_program_address(&[GLOBAL_CONFIG_SEED], &paper_trading::id()).0
}

pub fn demo_pda(trader: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[DEMO_ACCOUNT_SEED, trader.as_ref()], &paper_trading::id()).0
}

pub fn program_data() -> Pubkey {
    Pubkey::find_program_address(&[paper_trading::id().as_ref()], &bpf_loader_upgradeable::id()).0
}

/// A chain with the program deployed, whose upgrade authority is `deployer`.
pub fn world() -> World {
    let mut svm = LiteSVM::new().with_precompiles();
    let bytes = include_bytes!(concat!(env!("CARGO_TARGET_TMPDIR"), "/../deploy/paper_trading.so"));
    svm.add_program(paper_trading::id(), bytes).unwrap();

    // The test loader leaves the upgrade authority empty: write the deployer in. The program-data header is a 4-byte tag, a slot (8 bytes), then Option<Pubkey>.
    let deployer = Keypair::new();
    let mut data_account = svm.get_account(&program_data()).unwrap();
    data_account.data[12] = 1;
    data_account.data[13..45].copy_from_slice(deployer.pubkey().as_ref());
    svm.set_account(program_data(), data_account).unwrap();

    let mut clock = svm.get_sysvar::<anchor_lang::solana_program::clock::Clock>();
    clock.unix_timestamp = NOW;
    clock.slot = 100;
    svm.set_sysvar(&clock);

    svm.airdrop(&deployer.pubkey(), 10 * SOL).unwrap();
    World { svm, deployer }
}

/// A chain whose config is set up, with the key that signs prices.
pub fn world_with_config() -> (World, Keypair) {
    let mut w = world();
    let price_signer = Keypair::new();
    send(&mut w.svm, init_config_ix(&w.deployer.pubkey(), price_signer.pubkey()), &w.deployer).unwrap();
    (w, price_signer)
}

/// A funded wallet with a demo account already opened.
pub fn trader_with_account(svm: &mut LiteSVM) -> Keypair {
    let trader = funded(svm);
    send(svm, init_account_ix(&trader.pubkey()), &trader).unwrap();
    trader
}

pub fn funded(svm: &mut LiteSVM) -> Keypair {
    let key = Keypair::new();
    svm.airdrop(&key.pubkey(), 10 * SOL).unwrap();
    key
}

/// Sends instructions signed by `signer` (who also pays). Returns the failure as text, so a test can look for the error code.
pub fn send_all(svm: &mut LiteSVM, ixs: &[Instruction], signer: &Keypair) -> Result<(), String> {
    svm.expire_blockhash();
    let msg = Message::new_with_blockhash(ixs, Some(&signer.pubkey()), &svm.latest_blockhash());
    let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), &[signer]).unwrap();
    svm.send_transaction(tx).map(|_| ()).map_err(|e| format!("{:?}", e.err))
}

pub fn send(svm: &mut LiteSVM, ix: Instruction, signer: &Keypair) -> Result<(), String> {
    send_all(svm, &[ix], signer)
}

pub fn expect_err(res: Result<(), String>, code: u32) {
    let e = res.expect_err("the transaction should have failed");
    assert!(e.contains(&format!("Custom({code})")), "expected error {code}, got {e}");
}

pub fn init_config_ix(authority: &Pubkey, price_signer: Pubkey) -> Instruction {
    Instruction::new_with_bytes(
        paper_trading::id(),
        &paper_trading::instruction::AdminInitConfig { price_signer }.data(),
        paper_trading::accounts::AdminInitConfig {
            authority: *authority,
            config: config_pda(),
            program: paper_trading::id(),
            program_data: program_data(),
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    )
}

pub fn set_signer_ix(admin: &Pubkey, price_signer: Pubkey) -> Instruction {
    Instruction::new_with_bytes(
        paper_trading::id(),
        &paper_trading::instruction::AdminSetPriceSigner { price_signer }.data(),
        paper_trading::accounts::AdminSetPriceSigner { admin: *admin, config: config_pda() }.to_account_metas(None),
    )
}

pub fn init_account_ix(trader: &Pubkey) -> Instruction {
    Instruction::new_with_bytes(
        paper_trading::id(),
        &paper_trading::instruction::UserInitDemoAccount {}.data(),
        paper_trading::accounts::UserInitDemoAccount { trader: *trader, demo_account: demo_pda(trader), system_program: system_program::ID }.to_account_metas(None),
    )
}

/// A reset of `account` signed by `trader`. They differ in the tests that try to reset someone else's account.
pub fn reset_ix(trader: &Pubkey, account: Pubkey) -> Instruction {
    Instruction::new_with_bytes(
        paper_trading::id(),
        &paper_trading::instruction::UserResetDemoAccount {}.data(),
        paper_trading::accounts::UserResetDemoAccount { trader: *trader, demo_account: account }.to_account_metas(None),
    )
}

pub fn config(svm: &LiteSVM) -> GlobalConfig {
    let a = svm.get_account(&config_pda()).expect("config exists");
    GlobalConfig::try_deserialize(&mut a.data.as_slice()).unwrap()
}

pub fn demo(svm: &LiteSVM, trader: &Pubkey) -> DemoAccount {
    let a = svm.get_account(&demo_pda(trader)).expect("demo account exists");
    DemoAccount::try_deserialize(&mut a.data.as_slice()).unwrap()
}

/// Writes `account` back over the trader's demo account, as if trades had happened.
pub fn overwrite(svm: &mut LiteSVM, trader: &Pubkey, account: &DemoAccount) {
    let key = demo_pda(trader);
    let mut stored = svm.get_account(&key).unwrap();
    let mut data = Vec::new();
    account.try_serialize(&mut data).unwrap();
    data.resize(stored.data.len(), 0);
    stored.data = data;
    svm.set_account(key, stored).unwrap();
}

/// A price in dollars per whole token (or coin), with 12 decimals.
pub fn px(dollars: f64) -> u64 {
    (dollars * PRICE_SCALE as f64).round() as u64
}

// ---- spot ----

/// A spot price for `token`, good for a minute.
pub fn quote(token: Pubkey, decimals: u8, price_usd: f64) -> Quote {
    Quote { token, decimals, price: px(price_usd), expires_at: NOW + 60 }
}

/// The ed25519 instruction the price signer's signature rides in: one signature, with its key and message inside the instruction itself.
pub fn ed25519_ix(signer: &Keypair, msg: &[u8]) -> Instruction {
    let signature = signer.sign_message(msg);
    ed25519_ix_with(signer.pubkey().as_ref(), signature.as_ref(), msg, [u16::MAX; 3])
}

/// The same, with the three instruction indexes chosen, to build one that points somewhere else.
pub fn ed25519_ix_with(public_key: &[u8], signature: &[u8], msg: &[u8], indexes: [u16; 3]) -> Instruction {
    let (public_key_at, signature_at, message_at) = (16u16, 48u16, 112u16);
    let mut data = vec![1u8, 0u8];
    for v in [signature_at, indexes[0], public_key_at, indexes[1], message_at, msg.len() as u16, indexes[2]] {
        data.extend_from_slice(&v.to_le_bytes());
    }
    data.extend_from_slice(public_key);
    data.extend_from_slice(signature);
    data.extend_from_slice(msg);
    Instruction { program_id: solana_sdk_ids::ed25519_program::ID, accounts: vec![], data }
}

/// The spot trade instruction, without its price.
pub fn trade_ix(trader: &Pubkey, side: Side, amount: u64, quote: Quote) -> Instruction {
    let accounts = paper_trading::accounts::UserSpot { trader: *trader, demo_account: demo_pda(trader), config: config_pda(), instructions: solana_instructions_sysvar::ID }.to_account_metas(None);
    let data = match side {
        Side::Buy => paper_trading::instruction::UserBuy { amount, quote }.data(),
        Side::Sell => paper_trading::instruction::UserSell { amount, quote }.data(),
    };
    Instruction::new_with_bytes(paper_trading::id(), &data, accounts)
}

/// A spot trade with its price signed by `price_signer` for the trader's next trade number.
pub fn signed_trade(svm: &LiteSVM, price_signer: &Keypair, trader: &Pubkey, side: Side, amount: u64, quote: Quote) -> Vec<Instruction> {
    let number = demo(svm, trader).trade_count;
    let msg = spot_message(&paper_trading::id(), trader, side, &quote, number);
    vec![ed25519_ix(price_signer, &msg), trade_ix(trader, side, amount, quote)]
}

/// Signs and sends one spot trade, as `trader`.
pub fn trade(svm: &mut LiteSVM, price_signer: &Keypair, trader: &Keypair, side: Side, amount: u64, quote: Quote) -> Result<(), String> {
    let ixs = signed_trade(svm, price_signer, &trader.pubkey(), side, amount, quote);
    send_all(svm, &ixs, trader)
}

// ---- perps ----

/// A market's name as the program keeps it: UTF-8, padded with zeros.
pub fn market(name: &str) -> [u8; 32] {
    let mut m = [0u8; 32];
    m[..name.len()].copy_from_slice(name.as_bytes());
    m
}

/// Prices for a BTC-like market (40x at most, 5 size decimals), all at `fill` but the mark, with no funding, good for a minute.
pub fn perp_quote(name: &str, fill: f64, mark: f64) -> PerpQuote {
    PerpQuote { market: market(name), fill_px: px(fill), mark_px: px(mark), oracle_px: px(mark), funding_hourly: 0, max_leverage: 40, sz_decimals: 5, fee_ppm: 450, expires_at: NOW + 60 }
}

fn perp_accounts(trader: &Pubkey) -> Vec<anchor_lang::solana_program::instruction::AccountMeta> {
    paper_trading::accounts::UserPerp { trader: *trader, demo_account: demo_pda(trader), config: config_pda(), instructions: solana_instructions_sysvar::ID }.to_account_metas(None)
}

/// Opens (or adds to) a position: side 0 long, 1 short, `margin_usd` whole dollars. Signed for the trader's next trade number.
pub fn open_perp(svm: &mut LiteSVM, price_signer: &Keypair, trader: &Keypair, side: u8, margin_usd: u64, leverage: u8, stop_px: u64, trims: Vec<Trim>, quote: PerpQuote) -> Result<(), String> {
    let t = trader.pubkey();
    let action = if side == 0 { PerpAction::OpenLong } else { PerpAction::OpenShort };
    let msg = perp_message(&paper_trading::id(), &t, action, &quote, demo(svm, &t).trade_count);
    let ix = Instruction::new_with_bytes(paper_trading::id(), &paper_trading::instruction::UserOpenPerp { side, margin: margin_usd * USD, leverage, stop_px, trims, quote }.data(), perp_accounts(&t));
    send_all(svm, &[ed25519_ix(price_signer, &msg), ix], trader)
}

/// Closes `fraction_bps` of the position on the quote's market. The price is signed for `action` (a close, unless a test says otherwise).
pub fn close_perp_as(svm: &mut LiteSVM, price_signer: &Keypair, trader: &Keypair, action: PerpAction, fraction_bps: u16, quote: PerpQuote) -> Result<(), String> {
    let t = trader.pubkey();
    let msg = perp_message(&paper_trading::id(), &t, action, &quote, demo(svm, &t).trade_count);
    let ix = Instruction::new_with_bytes(paper_trading::id(), &paper_trading::instruction::UserClosePerp { fraction_bps, quote }.data(), perp_accounts(&t));
    send_all(svm, &[ed25519_ix(price_signer, &msg), ix], trader)
}

pub fn close_perp(svm: &mut LiteSVM, price_signer: &Keypair, trader: &Keypair, fraction_bps: u16, quote: PerpQuote) -> Result<(), String> {
    close_perp_as(svm, price_signer, trader, PerpAction::Close, fraction_bps, quote)
}

pub fn set_exits(svm: &mut LiteSVM, trader: &Keypair, account: Pubkey, name: &str, stop_px: u64, trims: Vec<Trim>) -> Result<(), String> {
    let ix = Instruction::new_with_bytes(
        paper_trading::id(),
        &paper_trading::instruction::UserSetPerpExits { market: market(name), stop_px, trims }.data(),
        paper_trading::accounts::UserSetPerpExits { trader: trader.pubkey(), demo_account: account }.to_account_metas(None),
    );
    send(svm, ix, trader)
}

/// The keeper's settle of `trader`'s position on the quote's market, sent and paid by `keeper`, with the price signed for the account's next settle (`number` when given).
pub fn settle(svm: &mut LiteSVM, price_signer: &Keypair, keeper: &Keypair, trader: &Pubkey, quote: PerpQuote, number: Option<u64>) -> Result<(), String> {
    let n = number.unwrap_or_else(|| demo(svm, trader).keeper_count);
    let msg = perp_message(&paper_trading::id(), trader, PerpAction::Settle, &quote, n);
    let ix = Instruction::new_with_bytes(
        paper_trading::id(),
        &paper_trading::instruction::KeeperSettlePerp { quote }.data(),
        paper_trading::accounts::KeeperSettlePerp { payer: keeper.pubkey(), demo_account: demo_pda(trader), config: config_pda(), instructions: solana_instructions_sysvar::ID }.to_account_metas(None),
    );
    send_all(svm, &[ed25519_ix(price_signer, &msg), ix], keeper)
}

// ---- the vault and claims ----

pub fn vault_pda() -> Pubkey {
    Pubkey::find_program_address(&[VAULT_SEED], &paper_trading::id()).0
}

pub fn claim_pda(trader: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[CLAIM_SEED, trader.as_ref()], &paper_trading::id()).0
}

/// Puts test SOL in the vault, as anyone can: by sending it to the vault's address.
pub fn fund_vault(svm: &mut LiteSVM, lamports: u64) {
    svm.airdrop(&vault_pda(), lamports).unwrap();
}

pub fn vault_lamports(svm: &LiteSVM) -> u64 {
    svm.get_account(&vault_pda()).map(|a| a.lamports).unwrap_or(0)
}

pub fn lamports_of(svm: &LiteSVM, key: &Pubkey) -> u64 {
    svm.get_account(key).map(|a| a.lamports).unwrap_or(0)
}

/// The approval the server signs for one wallet's claim.
pub fn claim_approval(signer: &Keypair, trader: &Pubkey, expires_at: i64) -> Instruction {
    ed25519_ix(signer, &claim_message(&paper_trading::id(), trader, expires_at))
}

/// The claim instruction, paid for by `payer`.
pub fn claim_ix(payer: &Pubkey, trader: &Pubkey, expires_at: i64) -> Instruction {
    Instruction::new_with_bytes(
        paper_trading::id(),
        &paper_trading::instruction::UserClaimTestSol { expires_at }.data(),
        paper_trading::accounts::UserClaimTestSol {
            payer: *payer,
            trader: *trader,
            claim_record: claim_pda(trader),
            vault: vault_pda(),
            config: config_pda(),
            instructions: solana_instructions_sysvar::ID,
            system_program: system_program::ID,
        }
        .to_account_metas(None),
    )
}

/// An approved claim: the server's approval, then the claim. `relayer` pays; the wallet signs nothing.
pub fn claim(svm: &mut LiteSVM, approver: &Keypair, relayer: &Keypair, trader: &Pubkey, expires_at: i64) -> Result<(), String> {
    send_all(svm, &[claim_approval(approver, trader, expires_at), claim_ix(&relayer.pubkey(), trader, expires_at)], relayer)
}

pub fn withdraw_ix(admin: &Pubkey, lamports: u64) -> Instruction {
    Instruction::new_with_bytes(
        paper_trading::id(),
        &paper_trading::instruction::AdminWithdrawVault { lamports }.data(),
        paper_trading::accounts::AdminWithdrawVault { admin: *admin, config: config_pda(), vault: vault_pda(), system_program: system_program::ID }.to_account_metas(None),
    )
}

pub fn claim_record(svm: &LiteSVM, trader: &Pubkey) -> ClaimRecord {
    let a = svm.get_account(&claim_pda(trader)).expect("claim record exists");
    ClaimRecord::try_deserialize(&mut a.data.as_slice()).unwrap()
}

/// Moves the chain's clock to `unix_timestamp`.
pub fn set_time(svm: &mut LiteSVM, unix_timestamp: i64) {
    let mut clock = svm.get_sysvar::<anchor_lang::solana_program::clock::Clock>();
    clock.unix_timestamp = unix_timestamp;
    svm.set_sysvar(&clock);
}

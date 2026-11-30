//! Config and account instructions: who may do what, and what a new or reset account holds.

use {
    anchor_lang::{
        prelude::Pubkey,
        solana_program::{bpf_loader_upgradeable, instruction::Instruction, system_program},
        AccountDeserialize, AccountSerialize, InstructionData, ToAccountMetas,
    },
    litesvm::LiteSVM,
    paper_trading::{
        constants::{GLOBAL_CONFIG_SEED, PAPER_ACCOUNT_SEED, STARTING_BALANCE_LAMPORTS},
        state::{GlobalConfig, Lot, PaperAccount},
    },
    solana_keypair::Keypair,
    solana_message::{Message, VersionedMessage},
    solana_signer::Signer,
    solana_transaction::versioned::VersionedTransaction,
};

// Custom errors start at 6000, in the order they are declared in `PaperError`.
const NOT_UPGRADE_AUTHORITY: u32 = 6000;
const NOT_ADMIN: u32 = 6001;
const INVALID_PRICE_SIGNER: u32 = 6002;
// Anchor's own: a PDA that is not at its seeds.
const CONSTRAINT_SEEDS: u32 = 2006;

struct World {
    svm: LiteSVM,
    deployer: Keypair,
}

fn config_pda() -> Pubkey {
    Pubkey::find_program_address(&[GLOBAL_CONFIG_SEED], &paper_trading::id()).0
}

fn paper_pda(trader: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[PAPER_ACCOUNT_SEED, trader.as_ref()], &paper_trading::id()).0
}

fn program_data() -> Pubkey {
    Pubkey::find_program_address(&[paper_trading::id().as_ref()], &bpf_loader_upgradeable::id()).0
}

/// A chain with the program deployed, whose upgrade authority is `deployer`.
fn world() -> World {
    let mut svm = LiteSVM::new();
    let bytes = include_bytes!(concat!(env!("CARGO_TARGET_TMPDIR"), "/../deploy/paper_trading.so"));
    svm.add_program(paper_trading::id(), bytes).unwrap();

    // The test loader leaves the upgrade authority empty: write the deployer in. The program-data header is a 4-byte tag, a slot (8 bytes), then Option<Pubkey>.
    let deployer = Keypair::new();
    let mut data_account = svm.get_account(&program_data()).unwrap();
    data_account.data[12] = 1;
    data_account.data[13..45].copy_from_slice(deployer.pubkey().as_ref());
    svm.set_account(program_data(), data_account).unwrap();

    svm.airdrop(&deployer.pubkey(), 10_000_000_000).unwrap();
    World { svm, deployer }
}

fn funded(svm: &mut LiteSVM) -> Keypair {
    let key = Keypair::new();
    svm.airdrop(&key.pubkey(), 10_000_000_000).unwrap();
    key
}

/// Sends one instruction signed by `signer` (who also pays). Returns the failure as text, so a test can look for the error code.
fn send(svm: &mut LiteSVM, ix: Instruction, signer: &Keypair) -> Result<(), String> {
    svm.expire_blockhash();
    let msg = Message::new_with_blockhash(&[ix], Some(&signer.pubkey()), &svm.latest_blockhash());
    let tx = VersionedTransaction::try_new(VersionedMessage::Legacy(msg), &[signer]).unwrap();
    svm.send_transaction(tx).map(|_| ()).map_err(|e| format!("{:?}", e.err))
}

fn init_config_ix(authority: &Pubkey, price_signer: Pubkey) -> Instruction {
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

fn set_signer_ix(admin: &Pubkey, price_signer: Pubkey) -> Instruction {
    Instruction::new_with_bytes(
        paper_trading::id(),
        &paper_trading::instruction::AdminSetPriceSigner { price_signer }.data(),
        paper_trading::accounts::AdminSetPriceSigner { admin: *admin, config: config_pda() }.to_account_metas(None),
    )
}

fn init_account_ix(trader: &Pubkey) -> Instruction {
    Instruction::new_with_bytes(
        paper_trading::id(),
        &paper_trading::instruction::UserInitAccount {}.data(),
        paper_trading::accounts::UserInitAccount { trader: *trader, paper_account: paper_pda(trader), system_program: system_program::ID }.to_account_metas(None),
    )
}

/// A reset of `account` signed by `trader`. They differ in the tests that try to reset someone else's account.
fn reset_ix(trader: &Pubkey, account: Pubkey) -> Instruction {
    Instruction::new_with_bytes(
        paper_trading::id(),
        &paper_trading::instruction::UserResetAccount {}.data(),
        paper_trading::accounts::UserResetAccount { trader: *trader, paper_account: account }.to_account_metas(None),
    )
}

fn config(svm: &LiteSVM) -> GlobalConfig {
    let a = svm.get_account(&config_pda()).expect("config exists");
    GlobalConfig::try_deserialize(&mut a.data.as_slice()).unwrap()
}

fn paper(svm: &LiteSVM, trader: &Pubkey) -> PaperAccount {
    let a = svm.get_account(&paper_pda(trader)).expect("paper account exists");
    PaperAccount::try_deserialize(&mut a.data.as_slice()).unwrap()
}

fn expect_err(res: Result<(), String>, code: u32) {
    let e = res.expect_err("the transaction should have failed");
    assert!(e.contains(&format!("Custom({code})")), "expected error {code}, got {e}");
}

// ---- config ----

#[test]
fn upgrade_authority_creates_the_config() {
    let mut w = world();
    let signer = Pubkey::new_unique();
    send(&mut w.svm, init_config_ix(&w.deployer.pubkey(), signer), &w.deployer).unwrap();
    let c = config(&w.svm);
    assert_eq!(c.admin, w.deployer.pubkey());
    assert_eq!(c.price_signer, signer);
}

#[test]
fn anyone_else_cannot_create_the_config() {
    let mut w = world();
    let stranger = funded(&mut w.svm);
    expect_err(send(&mut w.svm, init_config_ix(&stranger.pubkey(), stranger.pubkey()), &stranger), NOT_UPGRADE_AUTHORITY);
    assert!(w.svm.get_account(&config_pda()).is_none());
}

#[test]
fn the_config_is_made_once() {
    let mut w = world();
    send(&mut w.svm, init_config_ix(&w.deployer.pubkey(), Pubkey::new_unique()), &w.deployer).unwrap();
    let before = config(&w.svm).price_signer;
    assert!(send(&mut w.svm, init_config_ix(&w.deployer.pubkey(), Pubkey::new_unique()), &w.deployer).is_err());
    assert_eq!(config(&w.svm).price_signer, before);
}

#[test]
fn the_config_refuses_an_empty_price_signer() {
    let mut w = world();
    expect_err(send(&mut w.svm, init_config_ix(&w.deployer.pubkey(), Pubkey::default()), &w.deployer), INVALID_PRICE_SIGNER);
}

#[test]
fn the_admin_can_change_the_price_signer() {
    let mut w = world();
    send(&mut w.svm, init_config_ix(&w.deployer.pubkey(), Pubkey::new_unique()), &w.deployer).unwrap();
    let next = Pubkey::new_unique();
    send(&mut w.svm, set_signer_ix(&w.deployer.pubkey(), next), &w.deployer).unwrap();
    assert_eq!(config(&w.svm).price_signer, next);
}

#[test]
fn only_the_admin_can_change_the_price_signer() {
    let mut w = world();
    let original = Pubkey::new_unique();
    send(&mut w.svm, init_config_ix(&w.deployer.pubkey(), original), &w.deployer).unwrap();
    let stranger = funded(&mut w.svm);
    expect_err(send(&mut w.svm, set_signer_ix(&stranger.pubkey(), stranger.pubkey()), &stranger), NOT_ADMIN);
    assert_eq!(config(&w.svm).price_signer, original);
}

#[test]
fn the_admin_cannot_set_an_empty_price_signer() {
    let mut w = world();
    send(&mut w.svm, init_config_ix(&w.deployer.pubkey(), Pubkey::new_unique()), &w.deployer).unwrap();
    expect_err(send(&mut w.svm, set_signer_ix(&w.deployer.pubkey(), Pubkey::default()), &w.deployer), INVALID_PRICE_SIGNER);
}

// ---- accounts ----

#[test]
fn a_new_account_starts_with_the_starting_balance() {
    let mut w = world();
    let trader = funded(&mut w.svm);
    send(&mut w.svm, init_account_ix(&trader.pubkey()), &trader).unwrap();
    let a = paper(&w.svm, &trader.pubkey());
    assert_eq!(a.trader, trader.pubkey());
    assert_eq!(a.balance_lamports, STARTING_BALANCE_LAMPORTS);
    assert_eq!(a.trade_count, 0);
    assert_eq!(a.reset_count, 0);
    assert!(a.lots.is_empty());
}

#[test]
fn an_account_is_opened_once_per_wallet() {
    let mut w = world();
    let trader = funded(&mut w.svm);
    send(&mut w.svm, init_account_ix(&trader.pubkey()), &trader).unwrap();
    assert!(send(&mut w.svm, init_account_ix(&trader.pubkey()), &trader).is_err());
}

#[test]
fn each_wallet_has_its_own_account() {
    let mut w = world();
    let a = funded(&mut w.svm);
    let b = funded(&mut w.svm);
    send(&mut w.svm, init_account_ix(&a.pubkey()), &a).unwrap();
    send(&mut w.svm, init_account_ix(&b.pubkey()), &b).unwrap();
    assert_eq!(paper(&w.svm, &a.pubkey()).trader, a.pubkey());
    assert_eq!(paper(&w.svm, &b.pubkey()).trader, b.pubkey());
}

/// Writes `account` back over the trader's paper account, as if trades had happened (buy and sell come later).
fn overwrite(svm: &mut LiteSVM, trader: &Pubkey, account: &PaperAccount) {
    let key = paper_pda(trader);
    let mut stored = svm.get_account(&key).unwrap();
    let mut data = Vec::new();
    account.try_serialize(&mut data).unwrap();
    data.resize(stored.data.len(), 0);
    stored.data = data;
    svm.set_account(key, stored).unwrap();
}

#[test]
fn a_reset_closes_the_lots_and_refills_the_balance() {
    let mut w = world();
    let trader = funded(&mut w.svm);
    send(&mut w.svm, init_account_ix(&trader.pubkey()), &trader).unwrap();

    let mut a = paper(&w.svm, &trader.pubkey());
    a.balance_lamports = 3;
    a.trade_count = 7;
    a.lots.push(Lot { mint: Pubkey::new_unique(), token_amount: 10, cost_lamports: 20, opened_slot: 1 });
    overwrite(&mut w.svm, &trader.pubkey(), &a);

    send(&mut w.svm, reset_ix(&trader.pubkey(), paper_pda(&trader.pubkey())), &trader).unwrap();
    let after = paper(&w.svm, &trader.pubkey());
    assert!(after.lots.is_empty());
    assert_eq!(after.balance_lamports, STARTING_BALANCE_LAMPORTS);
    assert_eq!(after.reset_count, 1);
    // The count is kept, so a price signed for an earlier trade number cannot be used again.
    assert_eq!(after.trade_count, 7);
}

#[test]
fn nobody_can_reset_another_wallets_account() {
    let mut w = world();
    let victim = funded(&mut w.svm);
    let attacker = funded(&mut w.svm);
    send(&mut w.svm, init_account_ix(&victim.pubkey()), &victim).unwrap();

    let mut a = paper(&w.svm, &victim.pubkey());
    a.balance_lamports = 5;
    overwrite(&mut w.svm, &victim.pubkey(), &a);

    expect_err(send(&mut w.svm, reset_ix(&attacker.pubkey(), paper_pda(&victim.pubkey())), &attacker), CONSTRAINT_SEEDS);
    assert_eq!(paper(&w.svm, &victim.pubkey()).balance_lamports, 5);
}

#[test]
fn a_reset_needs_an_account_first() {
    let mut w = world();
    let trader = funded(&mut w.svm);
    assert!(send(&mut w.svm, reset_ix(&trader.pubkey(), paper_pda(&trader.pubkey())), &trader).is_err());
}

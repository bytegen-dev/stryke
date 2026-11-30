//! Config and account instructions: who may do what, and what a new or reset account holds.

mod common;
use common::*;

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

#[test]
fn a_reset_closes_the_lots_and_refills_the_balance() {
    let mut w = world();
    let trader = funded(&mut w.svm);
    send(&mut w.svm, init_account_ix(&trader.pubkey()), &trader).unwrap();

    let mut a = paper(&w.svm, &trader.pubkey());
    a.balance_lamports = 3;
    a.trade_count = 7;
    a.lots.push(Lot { mint: Pubkey::new_unique(), token_amount: 10, cost_lamports: 20, opened_slot: 1, decimals: 0 });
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

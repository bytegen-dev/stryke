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
fn a_new_account_starts_with_ten_thousand_dollars() {
    let mut w = world();
    let trader = funded(&mut w.svm);
    send(&mut w.svm, init_account_ix(&trader.pubkey()), &trader).unwrap();
    let a = demo(&w.svm, &trader.pubkey());
    assert_eq!(a.trader, trader.pubkey());
    assert_eq!(a.balance, STARTING_BALANCE);
    assert_eq!(STARTING_BALANCE, 10_000 * USD);
    assert_eq!(a.trade_count, 0);
    assert_eq!(a.keeper_count, 0);
    assert_eq!(a.reset_count, 0);
    assert!(a.holdings.is_empty() && a.positions.is_empty());
}

#[test]
fn opening_an_account_costs_well_under_the_test_sol_a_wallet_gets() {
    let mut w = world();
    let trader = funded(&mut w.svm);
    send(&mut w.svm, init_account_ix(&trader.pubkey()), &trader).unwrap();
    let rent = w.svm.get_account(&demo_pda(&trader.pubkey())).unwrap().lamports;
    assert!(rent < CLAIM_LAMPORTS / 2, "rent is {rent}");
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
    assert_eq!(demo(&w.svm, &a.pubkey()).trader, a.pubkey());
    assert_eq!(demo(&w.svm, &b.pubkey()).trader, b.pubkey());
}

#[test]
fn a_reset_clears_holdings_and_positions_and_refills_the_balance() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    trade(&mut w.svm, &signer, &trader, Side::Buy, 10, quote(Pubkey::new_unique(), 0, 1.0)).unwrap();
    open_perp(&mut w.svm, &signer, &trader, 0, 100, 5, 0, vec![], perp_quote("BTC", 100_000.0, 100_000.0)).unwrap();

    send(&mut w.svm, reset_ix(&trader.pubkey(), demo_pda(&trader.pubkey())), &trader).unwrap();
    let after = demo(&w.svm, &trader.pubkey());
    assert!(after.holdings.is_empty() && after.positions.is_empty());
    assert_eq!(after.balance, STARTING_BALANCE);
    assert_eq!(after.reset_count, 1);
    // The count is kept, so a price signed for an earlier trade number cannot be used again.
    assert_eq!(after.trade_count, 2);
}

#[test]
fn nobody_can_reset_another_wallets_account() {
    let mut w = world();
    let victim = funded(&mut w.svm);
    let attacker = funded(&mut w.svm);
    send(&mut w.svm, init_account_ix(&victim.pubkey()), &victim).unwrap();

    let mut a = demo(&w.svm, &victim.pubkey());
    a.balance = 5;
    overwrite(&mut w.svm, &victim.pubkey(), &a);

    expect_err(send(&mut w.svm, reset_ix(&attacker.pubkey(), demo_pda(&victim.pubkey())), &attacker), CONSTRAINT_SEEDS);
    assert_eq!(demo(&w.svm, &victim.pubkey()).balance, 5);
}

#[test]
fn a_reset_needs_an_account_first() {
    let mut w = world();
    let trader = funded(&mut w.svm);
    assert!(send(&mut w.svm, reset_ix(&trader.pubkey(), demo_pda(&trader.pubkey())), &trader).is_err());
}

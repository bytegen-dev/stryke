//! The test SOL vault: who may take from it, once each, and how the admin gets it back.

mod common;
use common::*;

/// A vault holding `sol` SOL and a wallet to claim for, with the relayer that pays.
fn vault_with(sol: u64) -> (World, Keypair, Keypair, Keypair) {
    let (mut w, signer) = world_with_config();
    fund_vault(&mut w.svm, sol * SOL);
    let relayer = funded(&mut w.svm);
    let trader = Keypair::new();
    (w, signer, relayer, trader)
}

#[test]
fn a_claim_gives_the_wallet_its_test_sol_and_records_it() {
    let (mut w, signer, relayer, trader) = vault_with(5);
    assert_eq!(lamports_of(&w.svm, &trader.pubkey()), 0, "the wallet starts with nothing");
    let before = vault_lamports(&w.svm);
    claim(&mut w.svm, &signer, &relayer, &trader.pubkey(), NOW + 60).unwrap();
    assert_eq!(lamports_of(&w.svm, &trader.pubkey()), CLAIM_LAMPORTS);
    assert_eq!(vault_lamports(&w.svm), before - CLAIM_LAMPORTS);
    let record = claim_record(&w.svm, &trader.pubkey());
    assert_eq!((record.trader, record.lamports, record.claimed_at), (trader.pubkey(), CLAIM_LAMPORTS, NOW));
}

#[test]
fn a_wallet_claims_once() {
    let (mut w, signer, relayer, trader) = vault_with(5);
    claim(&mut w.svm, &signer, &relayer, &trader.pubkey(), NOW + 60).unwrap();
    assert!(claim(&mut w.svm, &signer, &relayer, &trader.pubkey(), NOW + 61).is_err());
    assert_eq!(lamports_of(&w.svm, &trader.pubkey()), CLAIM_LAMPORTS);
}

#[test]
fn an_approval_for_one_wallet_is_no_use_for_another() {
    let (mut w, signer, relayer, a) = vault_with(5);
    let b = Keypair::new();
    let ixs = [claim_approval(&signer, &a.pubkey(), NOW + 60), claim_ix(&relayer.pubkey(), &b.pubkey(), NOW + 60)];
    expect_err(send_all(&mut w.svm, &ixs, &relayer), QUOTE_MISMATCH);
    assert_eq!(lamports_of(&w.svm, &b.pubkey()), 0);
}

#[test]
fn an_approval_signed_by_someone_else_is_refused() {
    let (mut w, _signer, relayer, trader) = vault_with(5);
    let forger = Keypair::new();
    expect_err(claim(&mut w.svm, &forger, &relayer, &trader.pubkey(), NOW + 60), QUOTE_WRONG_SIGNER);
}

#[test]
fn an_expired_or_too_long_approval_is_refused() {
    let (mut w, signer, relayer, trader) = vault_with(5);
    expect_err(claim(&mut w.svm, &signer, &relayer, &trader.pubkey(), NOW - 1), QUOTE_EXPIRED);
    expect_err(claim(&mut w.svm, &signer, &relayer, &trader.pubkey(), NOW + 301), QUOTE_TOO_LONG);
}

#[test]
fn a_claim_needs_the_approval_right_before_it() {
    let (mut w, _signer, relayer, trader) = vault_with(5);
    expect_err(send(&mut w.svm, claim_ix(&relayer.pubkey(), &trader.pubkey(), NOW + 60), &relayer), QUOTE_MISSING);
}

#[test]
fn a_trade_price_cannot_stand_in_for_an_approval() {
    let (mut w, signer, relayer, trader) = vault_with(5);
    // Signed by the same key, and for this wallet, but it is a price for a trade: another tag and another length.
    let q = quote(Pubkey::new_unique(), 0, 1.0);
    let price = ed25519_ix(&signer, &spot_message(&paper_trading::id(), &trader.pubkey(), Side::Buy, &q, 0));
    expect_err(send_all(&mut w.svm, &[price, claim_ix(&relayer.pubkey(), &trader.pubkey(), q.expires_at)], &relayer), QUOTE_MISMATCH);
}

#[test]
fn a_claim_is_refused_when_the_vault_cannot_cover_it() {
    let (mut w, signer, relayer, trader) = vault_with(0);
    let keep = w.svm.minimum_balance_for_rent_exemption(0);
    // Just the rent minimum and one lamport short of a claim on top of it: the vault keeps its minimum, so there is nothing to give.
    fund_vault(&mut w.svm, keep + CLAIM_LAMPORTS - 1);
    expect_err(claim(&mut w.svm, &signer, &relayer, &trader.pubkey(), NOW + 60), VAULT_TOO_LOW);
    fund_vault(&mut w.svm, 1);
    claim(&mut w.svm, &signer, &relayer, &trader.pubkey(), NOW + 60).unwrap();
    assert_eq!(vault_lamports(&w.svm), keep);
}

#[test]
fn the_wallet_does_not_have_to_sign_or_pay() {
    let (mut w, signer, relayer, trader) = vault_with(5);
    let before = lamports_of(&w.svm, &relayer.pubkey());
    claim(&mut w.svm, &signer, &relayer, &trader.pubkey(), NOW + 60).unwrap();
    // The relayer paid the fee and the record's rent, and the wallet holds exactly the claim.
    assert!(lamports_of(&w.svm, &relayer.pubkey()) < before);
    assert_eq!(lamports_of(&w.svm, &trader.pubkey()), CLAIM_LAMPORTS);
}

// ---- taking SOL back out ----

#[test]
fn the_admin_can_take_test_sol_back() {
    let (mut w, _signer, _relayer, _trader) = vault_with(5);
    let before = lamports_of(&w.svm, &w.deployer.pubkey());
    let vault_before = vault_lamports(&w.svm);
    let deployer = Keypair::try_from(w.deployer.to_bytes().as_slice()).unwrap();
    send(&mut w.svm, withdraw_ix(&deployer.pubkey(), 2 * SOL), &deployer).unwrap();
    assert_eq!(vault_lamports(&w.svm), vault_before - 2 * SOL);
    assert!(lamports_of(&w.svm, &deployer.pubkey()) > before + SOL, "the admin received it, less the fee");
}

#[test]
fn nobody_else_can_take_from_the_vault() {
    let (mut w, _signer, relayer, _trader) = vault_with(5);
    let before = vault_lamports(&w.svm);
    expect_err(send(&mut w.svm, withdraw_ix(&relayer.pubkey(), SOL), &relayer), NOT_ADMIN);
    assert_eq!(vault_lamports(&w.svm), before);
}

#[test]
fn the_vault_keeps_its_rent_minimum_and_a_zero_withdrawal_is_refused() {
    let (mut w, _signer, _relayer, _trader) = vault_with(5);
    let deployer = Keypair::try_from(w.deployer.to_bytes().as_slice()).unwrap();
    let all = vault_lamports(&w.svm);
    expect_err(send(&mut w.svm, withdraw_ix(&deployer.pubkey(), all), &deployer), VAULT_TOO_LOW);
    expect_err(send(&mut w.svm, withdraw_ix(&deployer.pubkey(), all + 1), &deployer), VAULT_TOO_LOW);
    expect_err(send(&mut w.svm, withdraw_ix(&deployer.pubkey(), 0), &deployer), INVALID_AMOUNT);
    let keep = w.svm.minimum_balance_for_rent_exemption(0);
    send(&mut w.svm, withdraw_ix(&deployer.pubkey(), all - keep), &deployer).unwrap();
    assert_eq!(vault_lamports(&w.svm), keep);
}

// ---- ways to hurt the vault ----

#[test]
fn only_so_many_claims_a_day_and_then_the_window_starts_again() {
    let (mut w, signer, relayer, _trader) = vault_with(10);
    for i in 0..DAILY_CLAIM_LIMIT {
        let t = Keypair::new();
        claim(&mut w.svm, &signer, &relayer, &t.pubkey(), NOW + 60).unwrap();
        assert_eq!(config(&w.svm).claims_in_window, i + 1);
    }
    assert_eq!(config(&w.svm).claims_window_start, NOW);
    let vault_before = vault_lamports(&w.svm);

    // The next one, from anyone, is refused: a stolen approval key cannot empty the vault faster than this.
    let late = Keypair::new();
    expect_err(claim(&mut w.svm, &signer, &relayer, &late.pubkey(), NOW + 60), CLAIM_LIMIT_REACHED);
    assert_eq!(lamports_of(&w.svm, &late.pubkey()), 0);
    assert_eq!(vault_lamports(&w.svm), vault_before);

    // A day on, the window has run out and starts again.
    set_time(&mut w.svm, NOW + CLAIM_WINDOW_SECS);
    claim(&mut w.svm, &signer, &relayer, &late.pubkey(), NOW + CLAIM_WINDOW_SECS + 60).unwrap();
    assert_eq!(lamports_of(&w.svm, &late.pubkey()), CLAIM_LAMPORTS);
    let c = config(&w.svm);
    assert_eq!((c.claims_window_start, c.claims_in_window), (NOW + CLAIM_WINDOW_SECS, 1));
}

#[test]
fn a_window_that_has_not_run_its_day_does_not_start_again() {
    let (mut w, signer, relayer, _trader) = vault_with(10);
    for _ in 0..DAILY_CLAIM_LIMIT {
        claim(&mut w.svm, &signer, &relayer, &Keypair::new().pubkey(), NOW + 60).unwrap();
    }
    // One second short of the day.
    set_time(&mut w.svm, NOW + CLAIM_WINDOW_SECS - 1);
    expect_err(claim(&mut w.svm, &signer, &relayer, &Keypair::new().pubkey(), NOW + CLAIM_WINDOW_SECS + 59), CLAIM_LIMIT_REACHED);
}

#[test]
fn test_sol_cannot_be_claimed_for_the_vault_itself() {
    let (mut w, signer, relayer, _trader) = vault_with(5);
    let before = vault_lamports(&w.svm);
    assert!(claim(&mut w.svm, &signer, &relayer, &vault_pda(), NOW + 60).is_err());
    assert_eq!(vault_lamports(&w.svm), before);
    assert!(w.svm.get_account(&claim_pda(&vault_pda())).is_none());
}

#[test]
fn sending_lamports_to_a_claim_record_ahead_of_time_does_not_block_the_claim() {
    let (mut w, signer, relayer, trader) = vault_with(5);
    // Someone pre-funds the wallet's claim record address, to make creating it fail.
    w.svm.airdrop(&claim_pda(&trader.pubkey()), 1_000_000).unwrap();
    claim(&mut w.svm, &signer, &relayer, &trader.pubkey(), NOW + 60).unwrap();
    assert_eq!(lamports_of(&w.svm, &trader.pubkey()), CLAIM_LAMPORTS);
}

#[test]
fn a_wallet_cannot_be_made_to_claim_for_less_than_the_approval_names() {
    // The approval names the wallet and the expiry; the amount is the program's. A claim with another expiry than the one signed is refused.
    let (mut w, signer, relayer, trader) = vault_with(5);
    let ixs = [claim_approval(&signer, &trader.pubkey(), NOW + 60), claim_ix(&relayer.pubkey(), &trader.pubkey(), NOW + 120)];
    expect_err(send_all(&mut w.svm, &ixs, &relayer), QUOTE_MISMATCH);
}

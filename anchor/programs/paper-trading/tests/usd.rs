//! The pUSD account: a second paper account per wallet, in dollars, beside the paper SOL one. Its prices are signed under their own tag.

mod common;
use common::*;

/// pUSD has nine decimals, like lamports: one dollar.
const USD: u64 = 1_000_000_000;

fn usd_trader(svm: &mut LiteSVM) -> Keypair {
    let trader = funded(svm);
    send(svm, init_usd_ix(&trader.pubkey()), &trader).unwrap();
    trader
}

/// A price of `dollars` per whole token, good for a minute.
fn usd_quote(mint: Pubkey, decimals: u8, dollars: u64) -> Quote {
    Quote { mint, decimals, price_lamports: dollars * USD, expires_at: NOW + 60 }
}

#[test]
fn a_pusd_account_opens_with_10000_and_sits_beside_the_paper_sol_one() {
    let (mut w, _) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    send(&mut w.svm, init_usd_ix(&trader.pubkey()), &trader).unwrap();
    let a = usd(&w.svm, &trader.pubkey());
    assert_eq!(a.balance_lamports, STARTING_BALANCE_USD);
    assert_eq!(a.balance_lamports, 10_000 * USD);
    assert_eq!(a.trader, trader.pubkey());
    assert_eq!(paper(&w.svm, &trader.pubkey()).balance_lamports, STARTING_BALANCE_LAMPORTS);
    assert_ne!(usd_pda(&trader.pubkey()), paper_pda(&trader.pubkey()));
    // One per wallet.
    assert!(send(&mut w.svm, init_usd_ix(&trader.pubkey()), &trader).is_err());
}

#[test]
fn a_pusd_buy_and_sell_move_only_the_pusd_account() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    send(&mut w.svm, init_usd_ix(&trader.pubkey()), &trader).unwrap();
    let token = Pubkey::new_unique();
    // Three whole tokens (18 decimals, as most EVM tokens) at $100 each, then sell two at $150.
    let three = 3_000_000_000_000_000_000u64;
    usd_trade(&mut w.svm, &signer, &trader, Side::Buy, three, usd_quote(token, 18, 100)).unwrap();
    assert_eq!(usd(&w.svm, &trader.pubkey()).balance_lamports, 10_000 * USD - 300 * USD);
    usd_trade(&mut w.svm, &signer, &trader, Side::Sell, three / 3 * 2, usd_quote(token, 18, 150)).unwrap();
    let a = usd(&w.svm, &trader.pubkey());
    assert_eq!(a.balance_lamports, 10_000 * USD - 300 * USD + 300 * USD);
    assert_eq!(a.trade_count, 2);
    assert_eq!(a.lots.len(), 1);
    assert_eq!(a.lots[0].cost_lamports, 100 * USD);
    // The paper SOL account did not move.
    let sol = paper(&w.svm, &trader.pubkey());
    assert_eq!((sol.balance_lamports, sol.trade_count, sol.lots.len()), (STARTING_BALANCE_LAMPORTS, 0, 0));
}

#[test]
fn a_price_signed_for_paper_sol_is_refused_in_the_pusd_account() {
    let (mut w, signer) = world_with_config();
    let trader = usd_trader(&mut w.svm);
    let q = usd_quote(Pubkey::new_unique(), 6, 1);
    expect_err(usd_trade_signed_as(&mut w.svm, &signer, &trader, Book::Sol, Side::Buy, 1_000_000, q), QUOTE_MISMATCH);
}

#[test]
fn a_price_signed_for_pusd_is_refused_in_the_paper_sol_account() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let t = trader.pubkey();
    let q = quote(Pubkey::new_unique(), 6, 1.0);
    let msg = message_for(Book::Usd, &paper_trading::id(), &t, Side::Buy, &q, 0);
    expect_err(send_all(&mut w.svm, &[ed25519_ix(&signer, &msg), trade_ix(&t, Side::Buy, 1_000_000, q)], &trader), QUOTE_MISMATCH);
}

#[test]
fn a_pusd_trade_needs_the_price_signer_and_enough_balance() {
    let (mut w, signer) = world_with_config();
    let trader = usd_trader(&mut w.svm);
    let token = Pubkey::new_unique();
    expect_err(usd_trade(&mut w.svm, &Keypair::new(), &trader, Side::Buy, 1, usd_quote(token, 0, 1)), QUOTE_WRONG_SIGNER);
    expect_err(usd_trade(&mut w.svm, &signer, &trader, Side::Buy, 10_001, usd_quote(token, 0, 1)), INSUFFICIENT_BALANCE);
    expect_err(usd_trade(&mut w.svm, &signer, &trader, Side::Sell, 1, usd_quote(token, 0, 1)), INSUFFICIENT_TOKENS);
}

#[test]
fn a_pusd_trade_needs_the_pusd_account_to_be_open() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let t = trader.pubkey();
    let q = usd_quote(Pubkey::new_unique(), 0, 1);
    let msg = message_for(Book::Usd, &paper_trading::id(), &t, Side::Buy, &q, 0);
    expect_err(send_all(&mut w.svm, &[ed25519_ix(&signer, &msg), usd_trade_ix(&t, usd_pda(&t), Side::Buy, 1, q)], &trader), ACCOUNT_NOT_INITIALIZED);
}

#[test]
fn nobody_can_trade_or_reset_another_wallets_pusd_account() {
    let (mut w, signer) = world_with_config();
    let owner = usd_trader(&mut w.svm);
    let other = usd_trader(&mut w.svm);
    let q = usd_quote(Pubkey::new_unique(), 0, 1);
    let msg = message_for(Book::Usd, &paper_trading::id(), &other.pubkey(), Side::Buy, &q, 0);
    let ixs = [ed25519_ix(&signer, &msg), usd_trade_ix(&other.pubkey(), usd_pda(&owner.pubkey()), Side::Buy, 1, q)];
    expect_err(send_all(&mut w.svm, &ixs, &other), CONSTRAINT_SEEDS);
    expect_err(send(&mut w.svm, reset_usd_ix(&other.pubkey(), usd_pda(&owner.pubkey())), &other), CONSTRAINT_SEEDS);
}

#[test]
fn a_pusd_reset_refills_it_and_leaves_paper_sol_alone() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    send(&mut w.svm, init_usd_ix(&trader.pubkey()), &trader).unwrap();
    let token = Pubkey::new_unique();
    usd_trade(&mut w.svm, &signer, &trader, Side::Buy, 5, usd_quote(token, 0, 100)).unwrap();
    trade(&mut w.svm, &signer, &trader, Side::Buy, 1, quote(Pubkey::new_unique(), 0, 1.0)).unwrap();
    send(&mut w.svm, reset_usd_ix(&trader.pubkey(), usd_pda(&trader.pubkey())), &trader).unwrap();
    let a = usd(&w.svm, &trader.pubkey());
    assert_eq!((a.balance_lamports, a.lots.len(), a.reset_count, a.trade_count), (STARTING_BALANCE_USD, 0, 1, 1));
    assert_eq!(paper(&w.svm, &trader.pubkey()).lots.len(), 1);
}

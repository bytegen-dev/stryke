//! Spot trades at a signed price: average cost, rounding, limits, and every way a price can be wrong.

mod common;
use common::*;

fn mint() -> Pubkey {
    Pubkey::new_unique()
}

// ---- the maths ----

#[test]
fn a_buy_spends_dollars_and_opens_a_holding() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let m = mint();
    // Two whole tokens (6 decimals) at $0.50 cost $1.
    trade(&mut w.svm, &signer, &trader, Side::Buy, 2_000_000, quote(m, 6, 0.5)).unwrap();
    let a = demo(&w.svm, &trader.pubkey());
    assert_eq!(a.balance, STARTING_BALANCE - USD);
    assert_eq!(a.trade_count, 1);
    assert_eq!(a.holdings, vec![Holding { token: m, amount: 2_000_000, cost: USD, opened_at: NOW, decimals: 6 }]);
}

#[test]
fn a_buy_rounds_the_cost_up_so_a_dust_buy_is_never_free() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let q = Quote { token: mint(), decimals: 6, price: 1, expires_at: NOW + 60 };
    trade(&mut w.svm, &signer, &trader, Side::Buy, 1, q).unwrap();
    assert_eq!(demo(&w.svm, &trader.pubkey()).balance, STARTING_BALANCE - 1);
}

#[test]
fn a_sell_rounds_the_proceeds_down_and_refuses_a_sale_worth_nothing() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let m = mint();
    trade(&mut w.svm, &signer, &trader, Side::Buy, 1_000_000, quote(m, 6, 1.0)).unwrap();
    let dust = Quote { token: m, decimals: 6, price: 1, expires_at: NOW + 60 };
    expect_err(trade(&mut w.svm, &signer, &trader, Side::Sell, 1, dust), INVALID_AMOUNT);
}

#[test]
fn buying_more_of_a_token_averages_its_cost_and_a_sell_takes_its_share() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let m = mint();
    // 10 tokens at $1, then 10 at $3: 20 that cost $40.
    trade(&mut w.svm, &signer, &trader, Side::Buy, 10, quote(m, 0, 1.0)).unwrap();
    trade(&mut w.svm, &signer, &trader, Side::Buy, 10, quote(m, 0, 3.0)).unwrap();
    let a = demo(&w.svm, &trader.pubkey());
    assert_eq!(a.holdings.len(), 1);
    assert_eq!(a.holdings[0].cost, 40 * USD);
    assert_eq!(a.holdings[0].opened_at, NOW);
    // Sell 15 at $4: $60 back, for 15 of the 20 (cost $30).
    trade(&mut w.svm, &signer, &trader, Side::Sell, 15, quote(m, 0, 4.0)).unwrap();
    let a = demo(&w.svm, &trader.pubkey());
    assert_eq!(a.balance, STARTING_BALANCE - 40 * USD + 60 * USD);
    assert_eq!(a.holdings[0].amount, 5);
    assert_eq!(a.holdings[0].cost, 10 * USD);
    assert_eq!(a.trade_count, 3);
}

#[test]
fn selling_everything_removes_the_holding() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let m = mint();
    trade(&mut w.svm, &signer, &trader, Side::Buy, 10, quote(m, 0, 1.0)).unwrap();
    trade(&mut w.svm, &signer, &trader, Side::Sell, 10, quote(m, 0, 1.0)).unwrap();
    let a = demo(&w.svm, &trader.pubkey());
    assert!(a.holdings.is_empty());
    assert_eq!(a.balance, STARTING_BALANCE);
}

#[test]
fn a_sell_leaves_other_tokens_alone() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let (a_mint, b_mint) = (mint(), mint());
    trade(&mut w.svm, &signer, &trader, Side::Buy, 10, quote(a_mint, 0, 1.0)).unwrap();
    trade(&mut w.svm, &signer, &trader, Side::Buy, 10, quote(b_mint, 0, 2.0)).unwrap();
    trade(&mut w.svm, &signer, &trader, Side::Sell, 10, quote(a_mint, 0, 1.0)).unwrap();
    let a = demo(&w.svm, &trader.pubkey());
    assert_eq!(a.holdings.len(), 1);
    assert_eq!(a.holdings[0].token, b_mint);
    assert_eq!(a.holdings[0].cost, 20 * USD);
}

#[test]
fn a_buy_cannot_cost_more_than_the_balance() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    expect_err(trade(&mut w.svm, &signer, &trader, Side::Buy, 10_001, quote(mint(), 0, 1.0)), INSUFFICIENT_BALANCE);
}

#[test]
fn a_sell_cannot_be_more_than_is_held() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let m = mint();
    trade(&mut w.svm, &signer, &trader, Side::Buy, 10, quote(m, 0, 1.0)).unwrap();
    expect_err(trade(&mut w.svm, &signer, &trader, Side::Sell, 11, quote(m, 0, 1.0)), INSUFFICIENT_TOKENS);
}

#[test]
fn a_token_never_bought_cannot_be_sold() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    expect_err(trade(&mut w.svm, &signer, &trader, Side::Sell, 1, quote(mint(), 0, 1.0)), INSUFFICIENT_TOKENS);
}

#[test]
fn an_amount_of_zero_is_refused() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    expect_err(trade(&mut w.svm, &signer, &trader, Side::Buy, 0, quote(mint(), 0, 1.0)), INVALID_AMOUNT);
}

#[test]
fn a_price_of_zero_or_odd_decimals_is_refused() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    expect_err(trade(&mut w.svm, &signer, &trader, Side::Buy, 1, Quote { price: 0, ..quote(mint(), 0, 1.0) }), INVALID_QUOTE);
    expect_err(trade(&mut w.svm, &signer, &trader, Side::Buy, 1, quote(mint(), 19, 1.0)), INVALID_QUOTE);
}

#[test]
fn an_account_holds_at_most_twenty_tokens() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    for _ in 0..MAX_HOLDINGS {
        trade(&mut w.svm, &signer, &trader, Side::Buy, 1, quote(mint(), 0, 1.0)).unwrap();
    }
    expect_err(trade(&mut w.svm, &signer, &trader, Side::Buy, 1, quote(mint(), 0, 1.0)), TOO_MANY_HOLDINGS);
}

#[test]
fn a_trade_needs_an_account() {
    let (mut w, signer) = world_with_config();
    let trader = funded(&mut w.svm);
    let q = quote(mint(), 0, 1.0);
    let msg = spot_message(&paper_trading::id(), &trader.pubkey(), Side::Buy, &q, 0);
    expect_err(send_all(&mut w.svm, &[ed25519_ix(&signer, &msg), trade_ix(&trader.pubkey(), Side::Buy, 1, q)], &trader), ACCOUNT_NOT_INITIALIZED);
}

#[test]
fn a_token_keeps_one_number_of_decimals() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let m = mint();
    trade(&mut w.svm, &signer, &trader, Side::Buy, 1_000_000, quote(m, 6, 1.0)).unwrap();
    expect_err(trade(&mut w.svm, &signer, &trader, Side::Buy, 1, quote(m, 9, 1.0)), DECIMALS_MISMATCH);
    expect_err(trade(&mut w.svm, &signer, &trader, Side::Sell, 1_000_000_000, quote(m, 9, 1.0)), DECIMALS_MISMATCH);
}

// ---- the signed price ----

#[test]
fn a_price_signed_by_someone_else_is_refused() {
    let (mut w, _signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let forger = Keypair::new();
    expect_err(trade(&mut w.svm, &forger, &trader, Side::Buy, 1, quote(mint(), 0, 1.0)), QUOTE_WRONG_SIGNER);
}

#[test]
fn a_price_changed_after_signing_is_refused() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let m = mint();
    let signed_for = quote(m, 0, 1.0);
    let msg = spot_message(&paper_trading::id(), &trader.pubkey(), Side::Sell, &signed_for, 0);
    // Signed at 1 SOL, but the trade asks for 1000.
    let ixs = vec![ed25519_ix(&signer, &msg), trade_ix(&trader.pubkey(), Side::Sell, 1, quote(m, 0, 1000.0))];
    expect_err(send_all(&mut w.svm, &ixs, &trader), QUOTE_MISMATCH);
}

#[test]
fn a_price_for_a_buy_cannot_be_used_to_sell() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let m = mint();
    trade(&mut w.svm, &signer, &trader, Side::Buy, 10, quote(m, 0, 1.0)).unwrap();
    let q = quote(m, 0, 1.0);
    let msg = spot_message(&paper_trading::id(), &trader.pubkey(), Side::Buy, &q, 1);
    let ixs = vec![ed25519_ix(&signer, &msg), trade_ix(&trader.pubkey(), Side::Sell, 10, q)];
    expect_err(send_all(&mut w.svm, &ixs, &trader), QUOTE_MISMATCH);
}

#[test]
fn a_price_for_one_token_cannot_be_used_for_another() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let cheap = quote(mint(), 0, 0.001);
    let msg = spot_message(&paper_trading::id(), &trader.pubkey(), Side::Buy, &cheap, 0);
    let swapped = Quote { token: mint(), ..cheap };
    let ixs = vec![ed25519_ix(&signer, &msg), trade_ix(&trader.pubkey(), Side::Buy, 1, swapped)];
    expect_err(send_all(&mut w.svm, &ixs, &trader), QUOTE_MISMATCH);
}

#[test]
fn a_price_signed_for_one_trader_cannot_be_used_by_another() {
    let (mut w, signer) = world_with_config();
    let alice = trader_with_account(&mut w.svm);
    let bob = trader_with_account(&mut w.svm);
    let q = quote(mint(), 0, 1.0);
    let msg = spot_message(&paper_trading::id(), &alice.pubkey(), Side::Buy, &q, 0);
    let ixs = vec![ed25519_ix(&signer, &msg), trade_ix(&bob.pubkey(), Side::Buy, 1, q)];
    expect_err(send_all(&mut w.svm, &ixs, &bob), QUOTE_MISMATCH);
}

#[test]
fn a_signed_price_works_once() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let ixs = signed_trade(&w.svm, &signer, &trader.pubkey(), Side::Buy, 1, quote(mint(), 0, 1.0));
    send_all(&mut w.svm, &ixs, &trader).unwrap();
    // The same price again (with a new blockhash): the trade number has moved on.
    expect_err(send_all(&mut w.svm, &ixs, &trader), QUOTE_MISMATCH);
    assert_eq!(demo(&w.svm, &trader.pubkey()).holdings.len(), 1);
}

#[test]
fn a_price_signed_before_a_reset_is_no_use_after_it() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let m = mint();
    let q = quote(m, 0, 1.0);
    let before = signed_trade(&w.svm, &signer, &trader.pubkey(), Side::Buy, 1, q);
    trade(&mut w.svm, &signer, &trader, Side::Buy, 1, quote(m, 0, 1.0)).unwrap();
    send(&mut w.svm, reset_ix(&trader.pubkey(), demo_pda(&trader.pubkey())), &trader).unwrap();
    expect_err(send_all(&mut w.svm, &before, &trader), QUOTE_MISMATCH);
}

#[test]
fn an_expired_price_is_refused() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let old = Quote { expires_at: NOW - 1, ..quote(mint(), 0, 1.0) };
    expect_err(trade(&mut w.svm, &signer, &trader, Side::Buy, 1, old), QUOTE_EXPIRED);
}

#[test]
fn a_price_that_runs_too_long_is_refused() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let long = Quote { expires_at: NOW + 301, ..quote(mint(), 0, 1.0) };
    expect_err(trade(&mut w.svm, &signer, &trader, Side::Buy, 1, long), QUOTE_TOO_LONG);
    let edge = Quote { expires_at: NOW + 300, ..quote(mint(), 0, 1.0) };
    trade(&mut w.svm, &signer, &trader, Side::Buy, 1, edge).unwrap();
}

#[test]
fn a_trade_without_a_signed_price_is_refused() {
    let (mut w, _signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    // First in the transaction: nothing before it.
    expect_err(send(&mut w.svm, trade_ix(&trader.pubkey(), Side::Buy, 1, quote(mint(), 0, 1.0)), &trader), QUOTE_MISSING);
}

#[test]
fn the_signed_price_must_be_right_before_the_trade() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let q = quote(mint(), 0, 1.0);
    let msg = spot_message(&paper_trading::id(), &trader.pubkey(), Side::Buy, &q, 0);
    let filler = anchor_lang::solana_program::system_instruction::transfer(&trader.pubkey(), &Pubkey::new_unique(), 1);
    let ixs = vec![ed25519_ix(&signer, &msg), filler, trade_ix(&trader.pubkey(), Side::Buy, 1, q)];
    expect_err(send_all(&mut w.svm, &ixs, &trader), QUOTE_MISSING);
}

#[test]
fn a_signature_that_points_at_another_instruction_is_refused() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let q = quote(mint(), 0, 1.0);
    let msg = spot_message(&paper_trading::id(), &trader.pubkey(), Side::Buy, &q, 0);
    let signature = signer.sign_message(&msg);
    // Instruction index 0 is the ed25519 instruction itself here, so the chain accepts it; but the program only accepts a signature that is inside its own instruction.
    for indexes in [[0, u16::MAX, u16::MAX], [u16::MAX, 0, u16::MAX], [u16::MAX, u16::MAX, 0]] {
        let ix = ed25519_ix_with(signer.pubkey().as_ref(), signature.as_ref(), &msg, indexes);
        expect_err(send_all(&mut w.svm, &[ix, trade_ix(&trader.pubkey(), Side::Buy, 1, q)], &trader), QUOTE_MALFORMED);
    }
}

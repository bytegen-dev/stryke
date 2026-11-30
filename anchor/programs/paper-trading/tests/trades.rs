//! Buying and selling at a signed price: the maths, first in first out, and every way a price can be wrong.

mod common;
use common::*;

fn mint() -> Pubkey {
    Pubkey::new_unique()
}

// ---- the maths ----

#[test]
fn a_buy_spends_paper_sol_and_opens_a_lot() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let m = mint();
    // Two whole tokens (6 decimals) at half a SOL each cost one SOL.
    trade(&mut w.svm, &signer, &trader, Side::Buy, 2_000_000, quote(m, 6, 0.5)).unwrap();

    let a = paper(&w.svm, &trader.pubkey());
    assert_eq!(a.balance_lamports, STARTING_BALANCE_LAMPORTS - SOL);
    assert_eq!(a.trade_count, 1);
    assert_eq!(a.lots, vec![Lot { mint: m, token_amount: 2_000_000, cost_lamports: SOL, opened_slot: 100, decimals: 6 }]);
}

#[test]
fn a_buy_rounds_the_cost_up_so_a_dust_buy_is_never_free() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    // One smallest unit at one lamport per whole token is a millionth of a lamport: it costs a whole one.
    let q = Quote { mint: mint(), decimals: 6, price_lamports: 1, expires_at: NOW + 60 };
    trade(&mut w.svm, &signer, &trader, Side::Buy, 1, q).unwrap();
    assert_eq!(paper(&w.svm, &trader.pubkey()).balance_lamports, STARTING_BALANCE_LAMPORTS - 1);
}

#[test]
fn a_sell_rounds_the_proceeds_down_and_refuses_a_sale_worth_nothing() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let m = mint();
    trade(&mut w.svm, &signer, &trader, Side::Buy, 1_000_000, quote(m, 6, 1.0)).unwrap();
    let dust = Quote { mint: m, decimals: 6, price_lamports: 1, expires_at: NOW + 60 };
    expect_err(trade(&mut w.svm, &signer, &trader, Side::Sell, 1, dust), INVALID_AMOUNT);
}

#[test]
fn a_sell_uses_the_oldest_lots_first() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let m = mint();
    // No decimals, to keep the numbers whole: 10 tokens at 1 SOL, then 10 at 3 SOL.
    trade(&mut w.svm, &signer, &trader, Side::Buy, 10, quote(m, 0, 1.0)).unwrap();
    trade(&mut w.svm, &signer, &trader, Side::Buy, 10, quote(m, 0, 3.0)).unwrap();
    assert_eq!(paper(&w.svm, &trader.pubkey()).balance_lamports, STARTING_BALANCE_LAMPORTS - 40 * SOL);

    // Sell 15 at 4 SOL: all of the first lot (cost 10) and 5 of the second (cost 15 of 30).
    trade(&mut w.svm, &signer, &trader, Side::Sell, 15, quote(m, 0, 4.0)).unwrap();
    let a = paper(&w.svm, &trader.pubkey());
    assert_eq!(a.balance_lamports, STARTING_BALANCE_LAMPORTS - 40 * SOL + 60 * SOL);
    assert_eq!(a.lots.len(), 1);
    assert_eq!(a.lots[0].token_amount, 5);
    assert_eq!(a.lots[0].cost_lamports, 15 * SOL);
    assert_eq!(a.trade_count, 3);
}

#[test]
fn selling_everything_closes_the_position() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let m = mint();
    trade(&mut w.svm, &signer, &trader, Side::Buy, 10, quote(m, 0, 1.0)).unwrap();
    trade(&mut w.svm, &signer, &trader, Side::Sell, 10, quote(m, 0, 1.0)).unwrap();
    let a = paper(&w.svm, &trader.pubkey());
    assert!(a.lots.is_empty());
    assert_eq!(a.balance_lamports, STARTING_BALANCE_LAMPORTS);
}

#[test]
fn a_sell_leaves_other_tokens_alone() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let (a, b) = (mint(), mint());
    trade(&mut w.svm, &signer, &trader, Side::Buy, 10, quote(a, 0, 1.0)).unwrap();
    trade(&mut w.svm, &signer, &trader, Side::Buy, 10, quote(b, 0, 2.0)).unwrap();
    trade(&mut w.svm, &signer, &trader, Side::Buy, 10, quote(a, 0, 1.0)).unwrap();
    trade(&mut w.svm, &signer, &trader, Side::Sell, 12, quote(a, 0, 1.0)).unwrap();
    let lots = paper(&w.svm, &trader.pubkey()).lots;
    assert_eq!(lots.iter().filter(|l| l.mint == b).map(|l| l.token_amount).sum::<u64>(), 10);
    assert_eq!(lots.iter().filter(|l| l.mint == a).map(|l| l.token_amount).sum::<u64>(), 8);
}

#[test]
fn a_part_sold_lot_keeps_the_rest_of_its_cost_to_the_lamport() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let m = mint();
    // 3 tokens for 10 lamports. Selling 1 gives up 3 lamports of cost (10/3 rounded down), leaving 7 for the other 2.
    let q = Quote { mint: m, decimals: 0, price_lamports: 10, expires_at: NOW + 60 };
    trade(&mut w.svm, &signer, &trader, Side::Buy, 1, q).unwrap();
    let mut a = paper(&w.svm, &trader.pubkey());
    a.lots[0] = Lot { mint: m, token_amount: 3, cost_lamports: 10, opened_slot: 1, decimals: 0 };
    overwrite(&mut w.svm, &trader.pubkey(), &a);

    let sell = Quote { mint: m, decimals: 0, price_lamports: 5, expires_at: NOW + 60 };
    trade(&mut w.svm, &signer, &trader, Side::Sell, 1, sell).unwrap();
    let lot = paper(&w.svm, &trader.pubkey()).lots[0];
    assert_eq!((lot.token_amount, lot.cost_lamports), (2, 7));
}

// ---- what a trade may not do ----

#[test]
fn a_buy_cannot_cost_more_than_the_balance() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    expect_err(trade(&mut w.svm, &signer, &trader, Side::Buy, 101, quote(mint(), 0, 1.0)), INSUFFICIENT_BALANCE);
    assert_eq!(paper(&w.svm, &trader.pubkey()).trade_count, 0);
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
    let free = Quote { mint: mint(), decimals: 0, price_lamports: 0, expires_at: NOW + 60 };
    expect_err(trade(&mut w.svm, &signer, &trader, Side::Buy, 1, free), INVALID_QUOTE);
    let odd = Quote { mint: mint(), decimals: 19, price_lamports: 1, expires_at: NOW + 60 };
    expect_err(trade(&mut w.svm, &signer, &trader, Side::Buy, 1, odd), INVALID_QUOTE);
}

#[test]
fn an_account_holds_at_most_32_lots() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    for _ in 0..32 {
        trade(&mut w.svm, &signer, &trader, Side::Buy, 1, quote(mint(), 0, 0.001)).unwrap();
    }
    expect_err(trade(&mut w.svm, &signer, &trader, Side::Buy, 1, quote(mint(), 0, 0.001)), TOO_MANY_LOTS);
}

#[test]
fn a_trade_needs_an_account() {
    let (mut w, signer) = world_with_config();
    let stranger = funded(&mut w.svm);
    let q = quote(mint(), 0, 1.0);
    // There is no account to read the trade number from, so sign for number 0 and let the trade itself refuse.
    let msg = message(&paper_trading::id(), &stranger.pubkey(), Side::Buy, &q, 0);
    let ixs = vec![ed25519_ix(&signer, &msg), trade_ix(&stranger.pubkey(), Side::Buy, 1, q)];
    assert!(send_all(&mut w.svm, &ixs, &stranger).is_err());
}

#[test]
fn a_token_keeps_one_number_of_decimals() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let m = mint();
    trade(&mut w.svm, &signer, &trader, Side::Buy, 10_000_000, quote(m, 6, 0.001)).unwrap();
    // Held with 6 decimals: a buy or a sell that says 9 would read the same raw amount as a thousand times less, so both are refused.
    expect_err(trade(&mut w.svm, &signer, &trader, Side::Buy, 10_000_000, quote(m, 9, 0.001)), DECIMALS_MISMATCH);
    expect_err(trade(&mut w.svm, &signer, &trader, Side::Sell, 10_000_000, quote(m, 9, 0.001)), DECIMALS_MISMATCH);
    trade(&mut w.svm, &signer, &trader, Side::Sell, 10_000_000, quote(m, 6, 0.001)).unwrap();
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
    let msg = message(&paper_trading::id(), &trader.pubkey(), Side::Sell, &signed_for, 0);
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
    let msg = message(&paper_trading::id(), &trader.pubkey(), Side::Buy, &q, 1);
    let ixs = vec![ed25519_ix(&signer, &msg), trade_ix(&trader.pubkey(), Side::Sell, 10, q)];
    expect_err(send_all(&mut w.svm, &ixs, &trader), QUOTE_MISMATCH);
}

#[test]
fn a_price_for_one_token_cannot_be_used_for_another() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let cheap = quote(mint(), 0, 0.001);
    let msg = message(&paper_trading::id(), &trader.pubkey(), Side::Buy, &cheap, 0);
    let swapped = Quote { mint: mint(), ..cheap };
    let ixs = vec![ed25519_ix(&signer, &msg), trade_ix(&trader.pubkey(), Side::Buy, 1, swapped)];
    expect_err(send_all(&mut w.svm, &ixs, &trader), QUOTE_MISMATCH);
}

#[test]
fn a_price_signed_for_one_trader_cannot_be_used_by_another() {
    let (mut w, signer) = world_with_config();
    let alice = trader_with_account(&mut w.svm);
    let bob = trader_with_account(&mut w.svm);
    let q = quote(mint(), 0, 1.0);
    let msg = message(&paper_trading::id(), &alice.pubkey(), Side::Buy, &q, 0);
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
    assert_eq!(paper(&w.svm, &trader.pubkey()).lots.len(), 1);
}

#[test]
fn a_price_signed_before_a_reset_is_no_use_after_it() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let m = mint();
    let q = quote(m, 0, 1.0);
    let before = signed_trade(&w.svm, &signer, &trader.pubkey(), Side::Buy, 1, q);
    trade(&mut w.svm, &signer, &trader, Side::Buy, 1, quote(m, 0, 1.0)).unwrap();
    send(&mut w.svm, reset_ix(&trader.pubkey(), paper_pda(&trader.pubkey())), &trader).unwrap();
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
    let msg = message(&paper_trading::id(), &trader.pubkey(), Side::Buy, &q, 0);
    let filler = anchor_lang::solana_program::system_instruction::transfer(&trader.pubkey(), &Pubkey::new_unique(), 1);
    let ixs = vec![ed25519_ix(&signer, &msg), filler, trade_ix(&trader.pubkey(), Side::Buy, 1, q)];
    expect_err(send_all(&mut w.svm, &ixs, &trader), QUOTE_MISSING);
}

#[test]
fn a_signature_that_points_at_another_instruction_is_refused() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let q = quote(mint(), 0, 1.0);
    let msg = message(&paper_trading::id(), &trader.pubkey(), Side::Buy, &q, 0);
    let signature = signer.sign_message(&msg);
    // Instruction index 0 is the ed25519 instruction itself here, so the chain accepts it; but the program only accepts a signature that is inside its own instruction.
    for indexes in [[0, u16::MAX, u16::MAX], [u16::MAX, 0, u16::MAX], [u16::MAX, u16::MAX, 0]] {
        let ix = ed25519_ix_with(signer.pubkey().as_ref(), signature.as_ref(), &msg, indexes);
        expect_err(send_all(&mut w.svm, &[ix, trade_ix(&trader.pubkey(), Side::Buy, 1, q)], &trader), QUOTE_MALFORMED);
    }
}

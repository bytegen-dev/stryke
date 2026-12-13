//! Predictions: buying and selling at a signed price, and paying out at a signed result.

mod common;
use common::*;
use paper_trading::{
    constants::PREDICT_ACCOUNT_SEED,
    quote::{predict_message, result_message, PredictQuote},
    state::PredictAccount,
};

const MARKET: u64 = 1_000_000_123;

fn pda(trader: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[PREDICT_ACCOUNT_SEED, trader.as_ref()], &paper_trading::id()).0
}

fn account(svm: &LiteSVM, trader: &Pubkey) -> PredictAccount {
    PredictAccount::try_deserialize(&mut svm.get_account(&pda(trader)).expect("predict account").data.as_slice()).unwrap()
}

fn opened(svm: &mut LiteSVM) -> Keypair {
    let trader = funded(svm);
    let ix = Instruction::new_with_bytes(
        paper_trading::id(),
        &paper_trading::instruction::UserInitPredictAccount {}.data(),
        paper_trading::accounts::UserInitPredictAccount { trader: trader.pubkey(), predict_account: pda(&trader.pubkey()), system_program: system_program::ID }.to_account_metas(None),
    );
    send(svm, ix, &trader).unwrap();
    trader
}

fn price(side: u8, cents: u64) -> PredictQuote {
    PredictQuote { market: MARKET, side, price: cents * 10_000, expires_at: NOW + 60 }
}

fn order(svm: &mut LiteSVM, signer: &Keypair, trader: &Keypair, action: u8, shares: u64, quote: PredictQuote) -> Result<(), String> {
    let t = trader.pubkey();
    let msg = predict_message(&paper_trading::id(), &t, action, &quote, account(svm, &t).trade_count);
    let data = if action == 0 { paper_trading::instruction::UserBuyPredict { shares, quote }.data() } else { paper_trading::instruction::UserSellPredict { shares, quote }.data() };
    let accounts = paper_trading::accounts::UserPredict { trader: t, predict_account: pda(&t), config: config_pda(), instructions: solana_instructions_sysvar::ID }.to_account_metas(None);
    send_all(svm, &[ed25519_ix(signer, &msg), Instruction::new_with_bytes(paper_trading::id(), &data, accounts)], trader)
}

fn settle(svm: &mut LiteSVM, signer: &Keypair, sender: &Keypair, trader: &Pubkey, outcome: u8) -> Result<(), String> {
    let msg = result_message(&paper_trading::id(), trader, MARKET, outcome, NOW + 60);
    let accounts = paper_trading::accounts::KeeperSettlePredict { predict_account: pda(trader), config: config_pda(), instructions: solana_instructions_sysvar::ID }.to_account_metas(None);
    let ix = Instruction::new_with_bytes(paper_trading::id(), &paper_trading::instruction::KeeperSettlePredict { market: MARKET, outcome, expires_at: NOW + 60 }.data(), accounts);
    send_all(svm, &[ed25519_ix(signer, &msg), ix], sender)
}

#[test]
fn a_buy_and_a_sell_move_the_balance_and_the_shares() {
    let (mut w, signer) = world_with_config();
    let trader = opened(&mut w.svm);
    order(&mut w.svm, &signer, &trader, 0, 100 * USD, price(0, 40)).unwrap();
    let a = account(&w.svm, &trader.pubkey());
    assert_eq!(a.balance, STARTING_BALANCE - 40 * USD);
    assert_eq!((a.stakes[0].shares, a.stakes[0].cost, a.trade_count), (100 * USD, 40 * USD, 1));
    order(&mut w.svm, &signer, &trader, 1, 50 * USD, price(0, 60)).unwrap();
    let a = account(&w.svm, &trader.pubkey());
    assert_eq!(a.balance, STARTING_BALANCE - 10 * USD);
    assert_eq!((a.stakes[0].shares, a.stakes[0].cost), (50 * USD, 20 * USD));
    expect_err(order(&mut w.svm, &signer, &trader, 1, 51 * USD, price(0, 60)), INSUFFICIENT_TOKENS);
    expect_err(order(&mut w.svm, &signer, &trader, 1, USD, price(1, 60)), POSITION_NOT_FOUND);
}

#[test]
fn a_price_must_be_the_servers_for_this_trade_and_under_a_dollar() {
    let (mut w, signer) = world_with_config();
    let trader = opened(&mut w.svm);
    expect_err(order(&mut w.svm, &Keypair::new(), &trader, 0, USD, price(0, 40)), QUOTE_WRONG_SIGNER);
    expect_err(order(&mut w.svm, &signer, &trader, 0, USD, price(0, 100)), INVALID_QUOTE);
    expect_err(order(&mut w.svm, &signer, &trader, 0, 100_000 * USD, price(0, 50)), INSUFFICIENT_BALANCE);
}

#[test]
fn the_result_pays_a_dollar_a_winning_share_once_and_anyone_may_send_it() {
    let (mut w, signer) = world_with_config();
    let trader = opened(&mut w.svm);
    order(&mut w.svm, &signer, &trader, 0, 100 * USD, price(0, 40)).unwrap();
    order(&mut w.svm, &signer, &trader, 0, 30 * USD, price(1, 50)).unwrap();
    let keeper = funded(&mut w.svm);
    let t = trader.pubkey();
    expect_err(settle(&mut w.svm, &keeper, &keeper, &t, 0), QUOTE_WRONG_SIGNER);
    settle(&mut w.svm, &signer, &keeper, &t, 0).unwrap();
    let a = account(&w.svm, &t);
    assert!(a.stakes.is_empty());
    assert_eq!(a.balance, STARTING_BALANCE - 55 * USD + 100 * USD);
    expect_err(settle(&mut w.svm, &signer, &keeper, &t, 0), POSITION_NOT_FOUND);
}

#[test]
fn a_called_off_question_pays_half_and_a_reset_starts_over() {
    let (mut w, signer) = world_with_config();
    let trader = opened(&mut w.svm);
    let t = trader.pubkey();
    order(&mut w.svm, &signer, &trader, 0, 10 * USD, price(1, 90)).unwrap();
    settle(&mut w.svm, &signer, &trader, &t, 2).unwrap();
    assert_eq!(account(&w.svm, &t).balance, STARTING_BALANCE - 4 * USD);
    let accounts = paper_trading::accounts::UserResetPredictAccount { trader: t, predict_account: pda(&t) }.to_account_metas(None);
    send(&mut w.svm, Instruction::new_with_bytes(paper_trading::id(), &paper_trading::instruction::UserResetPredictAccount {}.data(), accounts), &trader).unwrap();
    let a = account(&w.svm, &t);
    assert_eq!((a.balance, a.trade_count, a.reset_count), (STARTING_BALANCE, 1, 1));
}

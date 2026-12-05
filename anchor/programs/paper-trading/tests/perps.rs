//! Perps in the demo account: orders the person signs, the keeper's settles, and every way a signed price can be misused. The arithmetic itself is tested in engine.rs.

mod common;
use common::*;

fn btc(fill: f64) -> PerpQuote {
    perp_quote("BTC", fill, fill)
}

#[test]
fn a_long_opened_and_closed_higher_comes_back_with_its_gain() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    open_perp(&mut w.svm, &signer, &trader, 0, 1_000, 10, 0, vec![], btc(100_000.0)).unwrap();
    let a = demo(&w.svm, &trader.pubkey());
    assert_eq!(a.positions.len(), 1);
    assert_eq!(a.positions[0].size, 10_000_000);
    assert_eq!(a.perp_balance, STARTING_BALANCE - 1_000 * USD - 4_500_000);
    // Spot is not touched.
    assert_eq!(a.balance, STARTING_BALANCE);
    assert_eq!(a.trade_count, 1);

    close_perp(&mut w.svm, &signer, &trader, 10_000, btc(110_000.0)).unwrap();
    let a = demo(&w.svm, &trader.pubkey());
    assert!(a.positions.is_empty());
    assert_eq!(a.perp_balance, STARTING_BALANCE + 1_000 * USD - 4_500_000 - 4_950_000);
    assert_eq!(a.balance, STARTING_BALANCE);
    assert_eq!(a.trade_count, 2);
}

#[test]
fn spot_and_perps_have_their_own_balances() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    // Spending nearly all of spot leaves perps whole.
    trade(&mut w.svm, &signer, &trader, Side::Buy, 9_900, quote(Pubkey::new_unique(), 0, 1.0)).unwrap();
    open_perp(&mut w.svm, &signer, &trader, 1, 5_000, 10, 0, vec![], btc(100_000.0)).unwrap();
    let a = demo(&w.svm, &trader.pubkey());
    assert_eq!(a.balance, STARTING_BALANCE - 9_900 * USD);
    assert!(a.perp_balance < STARTING_BALANCE - 5_000 * USD + USD);
    // Perps cannot borrow from spot: what is left in perps is the limit.
    expect_err(open_perp(&mut w.svm, &signer, &trader, 0, 5_000, 10, 0, vec![], perp_quote("ETH", 3_000.0, 3_000.0)), INSUFFICIENT_BALANCE);
}

#[test]
fn a_price_signed_to_open_a_long_cannot_open_a_short_or_close() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let t = trader.pubkey();
    let q = btc(100_000.0);
    let long_msg = perp_message(&paper_trading::id(), &t, PerpAction::OpenLong, &q, 0);
    let short = Instruction::new_with_bytes(
        paper_trading::id(),
        &paper_trading::instruction::UserOpenPerp { side: 1, margin: 100 * USD, leverage: 5, stop_px: 0, trims: vec![], quote: q }.data(),
        paper_trading::accounts::UserPerp { trader: t, demo_account: demo_pda(&t), config: config_pda(), instructions: solana_instructions_sysvar::ID }.to_account_metas(None),
    );
    expect_err(send_all(&mut w.svm, &[ed25519_ix(&signer, &long_msg), short], &trader), QUOTE_MISMATCH);

    open_perp(&mut w.svm, &signer, &trader, 0, 100, 5, 0, vec![], q).unwrap();
    expect_err(close_perp_as(&mut w.svm, &signer, &trader, PerpAction::OpenLong, 10_000, q), QUOTE_MISMATCH);
    expect_err(close_perp_as(&mut w.svm, &signer, &trader, PerpAction::Settle, 10_000, q), QUOTE_MISMATCH);
}

#[test]
fn a_better_fill_than_the_one_signed_is_refused() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let t = trader.pubkey();
    let signed = btc(100_000.0);
    let msg = perp_message(&paper_trading::id(), &t, PerpAction::OpenLong, &signed, 0);
    let cheaper = PerpQuote { fill_px: px(50_000.0), ..signed };
    let ix = Instruction::new_with_bytes(
        paper_trading::id(),
        &paper_trading::instruction::UserOpenPerp { side: 0, margin: 100 * USD, leverage: 5, stop_px: 0, trims: vec![], quote: cheaper }.data(),
        paper_trading::accounts::UserPerp { trader: t, demo_account: demo_pda(&t), config: config_pda(), instructions: solana_instructions_sysvar::ID }.to_account_metas(None),
    );
    expect_err(send_all(&mut w.svm, &[ed25519_ix(&signer, &msg), ix], &trader), QUOTE_MISMATCH);
}

#[test]
fn a_price_signed_by_someone_else_is_refused() {
    let (mut w, _signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let forger = Keypair::new();
    expect_err(open_perp(&mut w.svm, &forger, &trader, 0, 100, 5, 0, vec![], btc(100_000.0)), QUOTE_WRONG_SIGNER);
}

#[test]
fn an_expired_perp_price_is_refused() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let old = PerpQuote { expires_at: NOW - 1, ..btc(100_000.0) };
    expect_err(open_perp(&mut w.svm, &signer, &trader, 0, 100, 5, 0, vec![], old), QUOTE_EXPIRED);
}

#[test]
fn the_keeper_liquidates_a_position_and_anyone_can_send_it() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    open_perp(&mut w.svm, &signer, &trader, 0, 1_000, 10, 0, vec![], btc(100_000.0)).unwrap();
    let before = demo(&w.svm, &trader.pubkey()).perp_balance;

    let keeper = funded(&mut w.svm);
    settle(&mut w.svm, &signer, &keeper, &trader.pubkey(), btc(90_000.0), None).unwrap();
    let a = demo(&w.svm, &trader.pubkey());
    assert!(a.positions.is_empty());
    assert_eq!(a.perp_balance, before);
    assert_eq!(a.keeper_count, 1);
    // The person's own count is untouched.
    assert_eq!(a.trade_count, 1);
}

#[test]
fn a_keeper_price_works_once() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    open_perp(&mut w.svm, &signer, &trader, 0, 1_000, 10, 0, vec![], btc(100_000.0)).unwrap();
    let keeper = funded(&mut w.svm);
    settle(&mut w.svm, &signer, &keeper, &trader.pubkey(), btc(100_000.0), Some(0)).unwrap();
    expect_err(settle(&mut w.svm, &signer, &keeper, &trader.pubkey(), btc(100_000.0), Some(0)), QUOTE_MISMATCH);
}

#[test]
fn a_keeper_settle_does_not_spoil_an_order_signed_before_it() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let t = trader.pubkey();
    open_perp(&mut w.svm, &signer, &trader, 0, 1_000, 10, 0, vec![], btc(100_000.0)).unwrap();

    // The person's close is signed for trade number 1; the keeper settles in between.
    let q = btc(101_000.0);
    let msg = perp_message(&paper_trading::id(), &t, PerpAction::Close, &q, 1);
    let keeper = funded(&mut w.svm);
    settle(&mut w.svm, &signer, &keeper, &t, btc(100_500.0), None).unwrap();
    let ix = Instruction::new_with_bytes(
        paper_trading::id(),
        &paper_trading::instruction::UserClosePerp { fraction_bps: 10_000, quote: q }.data(),
        paper_trading::accounts::UserPerp { trader: t, demo_account: demo_pda(&t), config: config_pda(), instructions: solana_instructions_sysvar::ID }.to_account_metas(None),
    );
    send_all(&mut w.svm, &[ed25519_ix(&signer, &msg), ix], &trader).unwrap();
    assert!(demo(&w.svm, &t).positions.is_empty());
}

#[test]
fn the_keeper_cannot_use_a_price_signed_for_the_persons_order() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let t = trader.pubkey();
    open_perp(&mut w.svm, &signer, &trader, 0, 1_000, 10, 0, vec![], btc(100_000.0)).unwrap();
    let q = btc(90_000.0);
    let close_msg = perp_message(&paper_trading::id(), &t, PerpAction::Close, &q, 0);
    let keeper = funded(&mut w.svm);
    let ix = Instruction::new_with_bytes(
        paper_trading::id(),
        &paper_trading::instruction::KeeperSettlePerp { quote: q }.data(),
        paper_trading::accounts::KeeperSettlePerp { payer: keeper.pubkey(), demo_account: demo_pda(&t), config: config_pda(), instructions: solana_instructions_sysvar::ID }.to_account_metas(None),
    );
    expect_err(send_all(&mut w.svm, &[ed25519_ix(&signer, &close_msg), ix], &keeper), QUOTE_MISMATCH);
}

#[test]
fn the_keeper_counts_funding_over_time() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    open_perp(&mut w.svm, &signer, &trader, 0, 1_000, 10, 0, vec![], btc(100_000.0)).unwrap();
    set_time(&mut w.svm, NOW + 7_200);
    // 0.01% an hour, for two hours, on $10,000.
    let q = PerpQuote { funding_hourly: 100_000_000, expires_at: NOW + 7_260, ..btc(100_000.0) };
    let keeper = funded(&mut w.svm);
    settle(&mut w.svm, &signer, &keeper, &trader.pubkey(), q, None).unwrap();
    let p = &demo(&w.svm, &trader.pubkey()).positions[0];
    assert_eq!(p.funding, 2 * USD as i64);
    assert_eq!(p.funding_at, NOW + 7_200);
}

#[test]
fn a_stop_set_later_is_kept_and_the_keeper_fires_it() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let t = trader.pubkey();
    open_perp(&mut w.svm, &signer, &trader, 0, 1_000, 10, 0, vec![], btc(100_000.0)).unwrap();
    set_exits(&mut w.svm, &trader, demo_pda(&t), "BTC", px(97_000.0), vec![Trim { px: px(110_000.0), fraction_bps: 5_000 }]).unwrap();
    let p = &demo(&w.svm, &t).positions[0];
    assert_eq!((p.stop_px, p.trims.len()), (px(97_000.0), 1));

    let keeper = funded(&mut w.svm);
    settle(&mut w.svm, &signer, &keeper, &t, btc(96_000.0), None).unwrap();
    assert!(demo(&w.svm, &t).positions.is_empty());
}

#[test]
fn a_stop_on_the_wrong_side_or_past_liquidation_is_refused() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let t = trader.pubkey();
    open_perp(&mut w.svm, &signer, &trader, 0, 1_000, 10, 0, vec![], btc(100_000.0)).unwrap();
    expect_err(set_exits(&mut w.svm, &trader, demo_pda(&t), "BTC", px(101_000.0), vec![]), INVALID_STOP);
    expect_err(set_exits(&mut w.svm, &trader, demo_pda(&t), "BTC", px(80_000.0), vec![]), INVALID_STOP);
    expect_err(set_exits(&mut w.svm, &trader, demo_pda(&t), "BTC", 0, vec![Trim { px: px(90_000.0), fraction_bps: 5_000 }]), INVALID_TRIMS);
}

#[test]
fn nobody_can_change_another_wallets_exits() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    let attacker = trader_with_account(&mut w.svm);
    open_perp(&mut w.svm, &signer, &trader, 0, 1_000, 10, px(97_000.0), vec![], btc(100_000.0)).unwrap();
    expect_err(set_exits(&mut w.svm, &attacker, demo_pda(&trader.pubkey()), "BTC", 0, vec![]), CONSTRAINT_SEEDS);
}

#[test]
fn a_close_after_a_stop_has_already_fired_does_nothing_and_does_not_fail() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    open_perp(&mut w.svm, &signer, &trader, 0, 1_000, 10, px(97_000.0), vec![], btc(100_000.0)).unwrap();
    // The mark is past the stop: settling first closes it at the stop, then there is nothing to close.
    close_perp(&mut w.svm, &signer, &trader, 10_000, btc(96_000.0)).unwrap();
    assert!(demo(&w.svm, &trader.pubkey()).positions.is_empty());
}

#[test]
fn the_limits_on_orders_hold() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    expect_err(open_perp(&mut w.svm, &signer, &trader, 0, 100, 41, 0, vec![], btc(100_000.0)), INVALID_LEVERAGE);
    expect_err(open_perp(&mut w.svm, &signer, &trader, 0, 1, 5, 0, vec![], btc(100_000.0)), BELOW_MINIMUM);
    open_perp(&mut w.svm, &signer, &trader, 0, 100, 5, 0, vec![], btc(100_000.0)).unwrap();
    expect_err(open_perp(&mut w.svm, &signer, &trader, 1, 100, 5, 0, vec![], btc(100_000.0)), OPPOSITE_SIDE);
    expect_err(open_perp(&mut w.svm, &signer, &trader, 0, 100, 4, 0, vec![], btc(100_000.0)), LEVERAGE_MISMATCH);
    expect_err(close_perp(&mut w.svm, &signer, &trader, 10_000, perp_quote("ETH", 3_000.0, 3_000.0)), POSITION_NOT_FOUND);
    expect_err(close_perp(&mut w.svm, &signer, &trader, 0, btc(100_000.0)), INVALID_FRACTION);
}

#[test]
fn an_account_holds_at_most_twelve_positions() {
    let (mut w, signer) = world_with_config();
    let trader = trader_with_account(&mut w.svm);
    for i in 0..MAX_POSITIONS {
        open_perp(&mut w.svm, &signer, &trader, 0, 20, 5, 0, vec![], perp_quote(&format!("M{i}"), 100.0, 100.0)).unwrap();
    }
    expect_err(open_perp(&mut w.svm, &signer, &trader, 0, 20, 5, 0, vec![], perp_quote("ONE-MORE", 100.0, 100.0)), TOO_MANY_POSITIONS);
}

#[test]
fn a_perp_order_needs_an_account() {
    let (mut w, signer) = world_with_config();
    let trader = funded(&mut w.svm);
    let q = btc(100_000.0);
    let t = trader.pubkey();
    let msg = perp_message(&paper_trading::id(), &t, PerpAction::OpenLong, &q, 0);
    let ix = Instruction::new_with_bytes(
        paper_trading::id(),
        &paper_trading::instruction::UserOpenPerp { side: 0, margin: 100 * USD, leverage: 5, stop_px: 0, trims: vec![], quote: q }.data(),
        paper_trading::accounts::UserPerp { trader: t, demo_account: demo_pda(&t), config: config_pda(), instructions: solana_instructions_sysvar::ID }.to_account_metas(None),
    );
    expect_err(send_all(&mut w.svm, &[ed25519_ix(&signer, &msg), ix], &trader), ACCOUNT_NOT_INITIALIZED);
}

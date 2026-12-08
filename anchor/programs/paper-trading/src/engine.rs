//! The demo account's rules, as plain functions on its state: spot at the average cost, and perps with isolated margin as Hyperliquid runs them. The instructions check
//! signatures and accounts, then call these. They are the same rules as the app had on its server (src/lib/perps/paper.ts), moved here with whole numbers:
//! dollars with 6 decimals, prices with 12, perp sizes with 8.

use anchor_lang::prelude::*;

use crate::{
    constants::*,
    error::PaperError,
    quote::{PerpQuote, Quote},
    state::{DemoAccount, Holding, PerpPosition, Trim},
};

/// Why a position (or part of it) closed.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum CloseReason {
    Close = 0,
    Stop = 1,
    Trim = 2,
    Liquidated = 3,
}

/// Size times price, in dollars with 6 decimals: size has 8 decimals and price 12, so 20, and 14 come off.
const NOTIONAL_DIV: u128 = (SIZE_SCALE as u128) * (PRICE_SCALE as u128) / (USD as u128);
const BPS: u64 = 10_000;
const PPM: u64 = 1_000_000;

fn overflow() -> Error {
    error!(PaperError::MathOverflow)
}

fn to_u64(v: u128) -> Result<u64> {
    u64::try_from(v).map_err(|_| overflow())
}

fn to_i64(v: i128) -> Result<i64> {
    i64::try_from(v).map_err(|_| overflow())
}

fn div_up(a: u128, b: u128) -> u128 {
    a.div_ceil(b)
}

// ---- spot ----

/// `amount` (in the token's smallest unit) at `price` per whole token, in dollars. A buy rounds up and a sell rounds down, so rounding never favours the trader.
pub fn spot_value(amount: u64, quote: &Quote, round_up: bool) -> Result<u64> {
    let scale = 10u128.pow(quote.decimals as u32) * (PRICE_SCALE as u128 / USD as u128);
    let product = (amount as u128).checked_mul(quote.price as u128).ok_or_else(overflow)?;
    to_u64(if round_up { div_up(product, scale) } else { product / scale })
}

/// Buys `amount` at the quote: it is paid from the balance and added to the token's holding (or a new one), at the average cost. Returns what it cost.
pub fn buy(account: &mut DemoAccount, amount: u64, quote: &Quote, now: i64) -> Result<u64> {
    require!(amount > 0, PaperError::InvalidAmount);
    let cost = spot_value(amount, quote, true)?;
    require!(cost > 0, PaperError::InvalidAmount);
    require!(account.balance >= cost, PaperError::InsufficientBalance);
    match account.holdings.iter_mut().find(|h| h.token == quote.token) {
        Some(h) => {
            require!(h.decimals == quote.decimals, PaperError::DecimalsMismatch);
            h.amount = h.amount.checked_add(amount).ok_or_else(overflow)?;
            h.cost = h.cost.checked_add(cost).ok_or_else(overflow)?;
        }
        None => {
            require!(account.holdings.len() < MAX_HOLDINGS as usize, PaperError::TooManyHoldings);
            account.holdings.push(Holding { token: quote.token, amount, cost, opened_at: now, decimals: quote.decimals });
        }
    }
    account.balance -= cost;
    Ok(cost)
}

/// Sells `amount` at the quote. The holding gives up its share of the cost (all of it when it is sold in full). Returns what came back and the gain or loss on it.
pub fn sell(account: &mut DemoAccount, amount: u64, quote: &Quote) -> Result<(u64, i64)> {
    require!(amount > 0, PaperError::InvalidAmount);
    let proceeds = spot_value(amount, quote, false)?;
    require!(proceeds > 0, PaperError::InvalidAmount);
    let at = account.holdings.iter().position(|h| h.token == quote.token).ok_or(PaperError::InsufficientTokens)?;
    let h = &mut account.holdings[at];
    require!(h.decimals == quote.decimals, PaperError::DecimalsMismatch);
    require!(h.amount >= amount, PaperError::InsufficientTokens);
    let part = if amount == h.amount { h.cost } else { to_u64(h.cost as u128 * amount as u128 / h.amount as u128)? };
    h.amount -= amount;
    h.cost -= part;
    if h.amount == 0 {
        account.holdings.remove(at);
    }
    account.balance = account.balance.checked_add(proceeds).ok_or_else(overflow)?;
    Ok((proceeds, to_i64(proceeds as i128 - part as i128)?))
}

// ---- perps ----

fn sign(p: &PerpPosition) -> i128 {
    if p.side == 0 {
        1
    } else {
        -1
    }
}

/// Size times price, in dollars.
pub fn notional(size: u64, px: u64) -> u128 {
    size as u128 * px as u128 / NOTIONAL_DIV
}

/// The gain or loss on the price move alone, at `px`, for `size` of the position.
pub fn unrealized(p: &PerpPosition, size: u64, px: u64) -> i128 {
    sign(p) * size as i128 * (px as i128 - p.entry_px as i128) / NOTIONAL_DIV as i128
}

/// The fee on a fill worth `value` dollars, rounded up.
fn fee(value: u128, fee_ppm: u32) -> u128 {
    div_up(value * fee_ppm as u128, PPM as u128)
}

/// Whether the position is at or past liquidation at the mark price: what is behind it has fallen to the maintenance margin.
pub fn is_liquidated(p: &PerpPosition, mark: u64) -> bool {
    let equity = p.margin as i128 + unrealized(p, p.size, mark);
    let maintenance = notional(p.size, mark) * p.maintenance_ppm as u128 / PPM as u128;
    equity <= maintenance as i128
}

/// Whether a stop at `px` is on the losing side of the entry and would be reached before liquidation.
fn valid_stop(p: &PerpPosition, px: u64) -> bool {
    let losing = if p.side == 0 { px < p.entry_px } else { px > p.entry_px };
    losing && px > 0 && !is_liquidated(p, px)
}

/// Checks take profits for the position as it is: each on the winning side of the entry and more than nothing, no more than four, together no more than what is still
/// open. Returns them nearest first.
fn checked_trims(p: &PerpPosition, trims: &[Trim]) -> Result<Vec<Trim>> {
    require!(trims.len() <= MAX_TRIMS as usize, PaperError::InvalidTrims);
    let mut total: u64 = 0;
    for t in trims {
        let winning = if p.side == 0 { t.px > p.entry_px } else { t.px < p.entry_px && t.px > 0 };
        require!(winning && t.fraction_bps > 0 && t.fraction_bps as u64 <= BPS, PaperError::InvalidTrims);
        total += t.fraction_bps as u64;
    }
    require!(total <= BPS, PaperError::InvalidTrims);
    let planned = p.size_at_open as u128 * total as u128 / BPS as u128;
    require!(planned <= p.size as u128, PaperError::InvalidTrims);
    let mut out = trims.to_vec();
    if p.side == 0 {
        out.sort_by_key(|t| t.px);
    } else {
        out.sort_by_key(|t| std::cmp::Reverse(t.px));
    }
    Ok(out)
}

/// The smallest size step of a market with `sz_decimals`.
/// Gives perps their own starting balance the first time an account that predates it trades perps. Its open positions (their margin was taken from the shared
/// balance) are closed into the perps balance from then on.
pub fn fund_perps(account: &mut DemoAccount) {
    if !account.perps_funded {
        account.perp_balance = STARTING_BALANCE;
        account.perps_funded = true;
    }
}

fn step(sz_decimals: u8) -> u64 {
    10u64.pow(8 - sz_decimals as u32)
}

/// What an open order asks for.
pub struct OpenOrder<'a> {
    pub market: [u8; 32],
    pub side: u8,
    pub margin: u64,
    pub leverage: u8,
    pub stop_px: u64,
    pub trims: &'a [Trim],
}

/// What a fill did: the size, the price and the margin and fee it took.
pub struct Fill {
    pub size: u64,
    pub px: u64,
    pub margin: u64,
    pub fee: u64,
}

/// Opens a position at the quote's fill price, or adds to the one on that market (same side, same leverage: the entry becomes the average, and its stop and take profits
/// stay if they still make sense). The account should be settled first.
pub fn open(account: &mut DemoAccount, order: &OpenOrder, quote: &PerpQuote, now: i64) -> Result<Fill> {
    require!(order.side <= 1, PaperError::InvalidAmount);
    require!(order.leverage >= 1 && order.leverage <= quote.max_leverage, PaperError::InvalidLeverage);
    require!(order.margin > 0, PaperError::InvalidAmount);
    let px = quote.fill_px;
    let held = account.positions.iter().position(|p| p.market == order.market);
    if let Some(i) = held {
        require!(account.positions[i].side == order.side, PaperError::OppositeSide);
        require!(account.positions[i].leverage == order.leverage, PaperError::LeverageMismatch);
    } else {
        require!(account.positions.len() < MAX_POSITIONS as usize, PaperError::TooManyPositions);
    }

    let want = order.margin as u128 * order.leverage as u128;
    let raw = want * NOTIONAL_DIV / px as u128;
    let size = to_u64(raw - raw % step(quote.sz_decimals) as u128)?;
    let value = notional(size, px);
    require!(size > 0 && value >= MIN_NOTIONAL as u128, PaperError::BelowMinimum);
    // The margin used is what the rounded size needs, so nothing is left behind the position by rounding.
    let margin = to_u64(div_up(value, order.leverage as u128))?;
    let fee = to_u64(fee(value, quote.fee_ppm))?;
    let total = margin.checked_add(fee).ok_or_else(overflow)?;
    fund_perps(account);
    require!(account.perp_balance >= total, PaperError::InsufficientBalance);

    match held {
        Some(i) => {
            let mut p = account.positions[i].clone();
            let new_size = p.size.checked_add(size).ok_or_else(overflow)?;
            p.entry_px = to_u64((p.size as u128 * p.entry_px as u128 + size as u128 * px as u128) / new_size as u128)?;
            p.size = new_size;
            p.size_at_open = p.size_at_open.checked_add(size).ok_or_else(overflow)?;
            p.margin_in = p.margin_in.checked_add(margin).ok_or_else(overflow)?;
            p.margin = p.margin.checked_add(margin as i64).ok_or_else(overflow)?;
            p.open_fee = p.open_fee.checked_add(fee).ok_or_else(overflow)?;
            require!(p.stop_px == 0 || valid_stop(&p, p.stop_px), PaperError::InvalidStop);
            p.trims = checked_trims(&p, &p.trims)?;
            account.positions[i] = p;
        }
        None => {
            let mut p = PerpPosition {
                market: order.market,
                side: order.side,
                leverage: order.leverage,
                sz_decimals: quote.sz_decimals,
                maintenance_ppm: (PPM / (2 * quote.max_leverage as u64)) as u32,
                size,
                size_at_open: size,
                entry_px: px,
                margin_in: margin,
                margin: margin as i64,
                open_fee: fee,
                funding: 0,
                stop_px: 0,
                trims: vec![],
                opened_at: now,
                funding_at: now,
            };
            if order.stop_px != 0 {
                require!(valid_stop(&p, order.stop_px), PaperError::InvalidStop);
                p.stop_px = order.stop_px;
            }
            p.trims = checked_trims(&p, order.trims)?;
            account.positions.push(p);
        }
    }
    account.perp_balance -= total;
    Ok(Fill { size, px, margin, fee })
}

/// Changes a position's stop (0 removes it) and take profits (an empty list removes them).
pub fn set_exits(account: &mut DemoAccount, market: &[u8; 32], stop_px: u64, trims: &[Trim]) -> Result<()> {
    let i = account.positions.iter().position(|p| &p.market == market).ok_or(PaperError::PositionNotFound)?;
    let mut p = account.positions[i].clone();
    require!(stop_px == 0 || valid_stop(&p, stop_px), PaperError::InvalidStop);
    p.stop_px = stop_px;
    p.trims = checked_trims(&p, trims)?;
    account.positions[i] = p;
    Ok(())
}

/// A part (or all) of a position that closed, for the event.
pub struct Closed {
    pub market: [u8; 32],
    pub side: u8,
    pub size: u64,
    pub entry_px: u64,
    pub exit_px: u64,
    pub leverage: u8,
    pub margin_in: u64,
    /// What came back less what went in (the margin and the opening fee).
    pub pnl: i64,
    pub fees: u64,
    pub funding: i64,
    pub opened_at: i64,
    pub reason: CloseReason,
}

/// Closes `size` of the position at index `i` at `px` (all of it when that is its whole size), paying the closing fee; a liquidation keeps the margin and pays nothing back.
fn close_some(account: &mut DemoAccount, i: usize, size: u64, px: u64, fee_ppm: u32, reason: CloseReason) -> Result<Closed> {
    let p = account.positions[i].clone();
    let all = size >= p.size;
    let q = if all { p.size } else { size };
    let share = |v: u128| -> u128 { if all { v } else { v * q as u128 / p.size as u128 } };
    let margin_in = to_u64(share(p.margin_in as u128))?;
    let open_fee = to_u64(share(p.open_fee as u128))?;
    let margin: i64 = if all { p.margin } else { to_i64(p.margin as i128 * q as i128 / p.size as i128)? };
    let funding: i64 = if all { p.funding } else { to_i64(p.funding as i128 * q as i128 / p.size as i128)? };
    let (back, close_fee) = if reason == CloseReason::Liquidated {
        (0u64, 0u64)
    } else {
        let close_fee = fee(notional(q, px), fee_ppm);
        let left = margin as i128 + unrealized(&p, q, px) - close_fee as i128;
        (to_u64(left.max(0) as u128)?, to_u64(close_fee)?)
    };
    if all {
        account.positions.remove(i);
    } else {
        let r = &mut account.positions[i];
        r.size -= q;
        r.margin_in -= margin_in;
        r.margin -= margin;
        r.open_fee -= open_fee;
        r.funding -= funding;
    }
    fund_perps(account);
    account.perp_balance = account.perp_balance.checked_add(back).ok_or_else(overflow)?;
    Ok(Closed {
        market: p.market,
        side: p.side,
        size: q,
        entry_px: p.entry_px,
        exit_px: px,
        leverage: p.leverage,
        margin_in,
        pnl: to_i64(back as i128 - margin_in as i128 - open_fee as i128)?,
        fees: open_fee.checked_add(close_fee).ok_or_else(overflow)?,
        funding,
        opened_at: p.opened_at,
        reason,
    })
}

/// Closes `fraction_bps` of the position on the quote's market at its fill price. A part close that would leave less than the minimum closes it all.
pub fn close(account: &mut DemoAccount, quote: &PerpQuote, fraction_bps: u16) -> Result<Closed> {
    require!(fraction_bps > 0 && fraction_bps as u64 <= BPS, PaperError::InvalidFraction);
    let i = account.positions.iter().position(|p| p.market == quote.market).ok_or(PaperError::PositionNotFound)?;
    let p = &account.positions[i];
    let px = quote.fill_px;
    let mut size = if fraction_bps as u64 == BPS {
        p.size
    } else {
        let raw = p.size as u128 * fraction_bps as u128 / BPS as u128;
        to_u64(raw - raw % step(p.sz_decimals) as u128)?
    };
    require!(size > 0, PaperError::InvalidAmount);
    if size < p.size && notional(p.size - size, px) < MIN_NOTIONAL as u128 {
        size = p.size;
    }
    close_some(account, i, size, px, quote.fee_ppm, CloseReason::Close)
}

/// Brings the position on the quote's market up to now: funding since it was last counted (on the oracle price, at the quote's hourly rate; longs pay when it is
/// positive), then liquidation, the stop and the take profits against the mark price. A stop and take profits fill at the quote's fill price. Returns what closed, in order.
pub fn settle(account: &mut DemoAccount, quote: &PerpQuote, now: i64) -> Result<Vec<Closed>> {
    let mut out = vec![];
    let Some(i) = account.positions.iter().position(|p| p.market == quote.market) else { return Ok(out) };
    {
        let p = &mut account.positions[i];
        let secs = (now - p.funding_at).max(0) as i128;
        if secs > 0 {
            let value = notional(p.size, quote.oracle_px) as i128;
            let paid = sign(p) * value * quote.funding_hourly as i128 * secs / (3600 * PRICE_SCALE as i128);
            let paid = to_i64(paid)?;
            p.margin = p.margin.checked_sub(paid).ok_or_else(overflow)?;
            p.funding = p.funding.checked_add(paid).ok_or_else(overflow)?;
            p.funding_at = now;
        }
    }
    let mark = quote.mark_px;
    if is_liquidated(&account.positions[i], mark) {
        let size = account.positions[i].size;
        out.push(close_some(account, i, size, mark, quote.fee_ppm, CloseReason::Liquidated)?);
        return Ok(out);
    }
    let p = &account.positions[i];
    if p.stop_px != 0 && (if p.side == 0 { mark <= p.stop_px } else { mark >= p.stop_px }) {
        let size = p.size;
        out.push(close_some(account, i, size, quote.fill_px, quote.fee_ppm, CloseReason::Stop)?);
        return Ok(out);
    }
    // Take profits reached, nearest first; one that would leave too little to trade takes the rest.
    loop {
        let p = &account.positions[i];
        let Some(t) = p.trims.first().copied() else { break };
        let reached = if p.side == 0 { mark >= t.px } else { mark <= t.px };
        if !reached {
            break;
        }
        account.positions[i].trims.remove(0);
        let p = &account.positions[i];
        let raw = p.size_at_open as u128 * t.fraction_bps as u128 / BPS as u128;
        let mut size = to_u64(raw - raw % step(p.sz_decimals) as u128)?.min(p.size);
        if size == 0 {
            continue;
        }
        if notional(p.size - size, quote.fill_px) < MIN_NOTIONAL as u128 {
            size = p.size;
        }
        let all = size == p.size;
        out.push(close_some(account, i, size, quote.fill_px, quote.fee_ppm, CloseReason::Trim)?);
        if all {
            break;
        }
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    const BTC: [u8; 32] = {
        let mut m = [0u8; 32];
        m[0] = b'B';
        m[1] = b'T';
        m[2] = b'C';
        m
    };

    fn px(dollars: f64) -> u64 {
        (dollars * PRICE_SCALE as f64) as u64
    }

    fn account() -> DemoAccount {
        DemoAccount { trader: Pubkey::default(), balance: STARTING_BALANCE, trade_count: 0, keeper_count: 0, reset_count: 0, bump: 0, perp_balance: STARTING_BALANCE, perps_funded: true, _reserved: [0; 23], holdings: vec![], positions: vec![] }
    }

    fn quote(fill: f64, mark: f64) -> PerpQuote {
        PerpQuote { market: BTC, fill_px: px(fill), mark_px: px(mark), oracle_px: px(mark), funding_hourly: 0, max_leverage: 40, sz_decimals: 5, fee_ppm: 450, expires_at: 0 }
    }

    fn order(side: u8, margin_usd: u64, leverage: u8) -> OpenOrder<'static> {
        OpenOrder { market: BTC, side, margin: margin_usd * USD, leverage, stop_px: 0, trims: &[] }
    }

    #[test]
    fn an_account_from_before_perps_had_their_own_balance_gets_one_on_its_first_perp_trade() {
        let mut a = account();
        a.perp_balance = 0;
        a.perps_funded = false;
        a.balance = 3_000 * USD;
        open(&mut a, &order(0, 1_000, 10), &quote(100_000.0, 100_000.0), 0).unwrap();
        assert!(a.perps_funded);
        assert_eq!(a.perp_balance, STARTING_BALANCE - 1_000 * USD - 4_500_000);
        assert_eq!(a.balance, 3_000 * USD);
    }

    #[test]
    fn a_long_opens_with_the_size_its_margin_buys_and_pays_the_fee() {
        let mut a = account();
        let f = open(&mut a, &order(0, 1_000, 10), &quote(100_000.0, 100_000.0), 0).unwrap();
        // $10,000 at $100,000 is 0.1 BTC.
        assert_eq!(f.size, 10_000_000);
        assert_eq!(f.margin, 1_000 * USD);
        assert_eq!(f.fee, 4_500_000);
        assert_eq!(a.perp_balance, STARTING_BALANCE - 1_000 * USD - 4_500_000);
        assert_eq!(a.balance, STARTING_BALANCE);
        assert_eq!(a.positions[0].maintenance_ppm, 12_500);
    }

    #[test]
    fn closing_at_a_higher_price_returns_margin_and_gain_less_the_fee() {
        let mut a = account();
        open(&mut a, &order(0, 1_000, 10), &quote(100_000.0, 100_000.0), 0).unwrap();
        let c = close(&mut a, &quote(110_000.0, 110_000.0), 10_000).unwrap();
        // 0.1 BTC up $10,000 is $1,000; the closing fee on $11,000 is $4.95.
        assert_eq!(c.pnl, (1_000 * USD - 4_950_000 - 4_500_000) as i64);
        assert_eq!(a.perp_balance, STARTING_BALANCE + 1_000 * USD - 4_950_000 - 4_500_000);
        assert!(a.positions.is_empty());
    }

    #[test]
    fn a_short_gains_when_the_price_falls() {
        let mut a = account();
        open(&mut a, &order(1, 1_000, 5), &quote(100_000.0, 100_000.0), 0).unwrap();
        let c = close(&mut a, &quote(90_000.0, 90_000.0), 10_000).unwrap();
        assert!(c.pnl > 0);
    }

    #[test]
    fn a_position_is_liquidated_when_the_mark_eats_its_margin() {
        let mut a = account();
        open(&mut a, &order(0, 1_000, 10), &quote(100_000.0, 100_000.0), 0).unwrap();
        let before = a.perp_balance;
        let out = settle(&mut a, &quote(91_000.0, 91_000.0), 0).unwrap();
        assert_eq!(out.len(), 1);
        assert_eq!(out[0].reason, CloseReason::Liquidated);
        assert_eq!(a.perp_balance, before);
        assert!(a.positions.is_empty());
    }

    #[test]
    fn a_stop_closes_at_the_fill_price_once_the_mark_reaches_it() {
        let mut a = account();
        let o = OpenOrder { stop_px: px(97_000.0), ..order(0, 1_000, 10) };
        open(&mut a, &o, &quote(100_000.0, 100_000.0), 0).unwrap();
        assert!(settle(&mut a, &quote(97_500.0, 97_500.0), 0).unwrap().is_empty());
        let out = settle(&mut a, &quote(96_900.0, 96_950.0), 0).unwrap();
        assert_eq!(out[0].reason, CloseReason::Stop);
        assert_eq!(out[0].exit_px, px(96_900.0));
    }

    #[test]
    fn a_stop_past_liquidation_or_on_the_winning_side_is_refused() {
        let mut a = account();
        let below_liq = OpenOrder { stop_px: px(80_000.0), ..order(0, 1_000, 10) };
        assert!(open(&mut a, &below_liq, &quote(100_000.0, 100_000.0), 0).is_err());
        let above = OpenOrder { stop_px: px(101_000.0), ..order(0, 1_000, 10) };
        assert!(open(&mut a, &above, &quote(100_000.0, 100_000.0), 0).is_err());
    }

    #[test]
    fn take_profits_close_their_share_nearest_first() {
        let mut a = account();
        let trims = [Trim { px: px(120_000.0), fraction_bps: 5_000 }, Trim { px: px(110_000.0), fraction_bps: 2_500 }];
        let o = OpenOrder { trims: &trims, ..order(0, 1_000, 10) };
        open(&mut a, &o, &quote(100_000.0, 100_000.0), 0).unwrap();
        assert_eq!(a.positions[0].trims[0].px, px(110_000.0));
        let out = settle(&mut a, &quote(111_000.0, 111_000.0), 0).unwrap();
        assert_eq!(out.len(), 1);
        assert_eq!(out[0].size, 2_500_000);
        assert_eq!(a.positions[0].size, 7_500_000);
        let out = settle(&mut a, &quote(125_000.0, 125_000.0), 0).unwrap();
        assert_eq!(out[0].size, 5_000_000);
        assert_eq!(a.positions[0].size, 2_500_000);
    }

    #[test]
    fn funding_is_paid_by_longs_when_the_rate_is_positive() {
        let mut a = account();
        open(&mut a, &order(0, 1_000, 10), &quote(100_000.0, 100_000.0), 0).unwrap();
        // 0.01% an hour on $10,000 for two hours is $2.
        let q = PerpQuote { funding_hourly: 100_000_000, ..quote(100_000.0, 100_000.0) };
        settle(&mut a, &q, 7_200).unwrap();
        assert_eq!(a.positions[0].funding, 2 * USD as i64);
        assert_eq!(a.positions[0].margin, (1_000 * USD - 2 * USD) as i64);
    }

    #[test]
    fn adding_to_a_position_averages_the_entry() {
        let mut a = account();
        open(&mut a, &order(0, 1_000, 10), &quote(100_000.0, 100_000.0), 0).unwrap();
        open(&mut a, &order(0, 1_100, 10), &quote(110_000.0, 110_000.0), 0).unwrap();
        assert_eq!(a.positions.len(), 1);
        assert_eq!(a.positions[0].size, 20_000_000);
        assert_eq!(a.positions[0].entry_px, px(105_000.0));
    }

    #[test]
    fn the_other_side_or_another_leverage_on_a_held_market_is_refused() {
        let mut a = account();
        open(&mut a, &order(0, 1_000, 10), &quote(100_000.0, 100_000.0), 0).unwrap();
        assert!(open(&mut a, &order(1, 1_000, 10), &quote(100_000.0, 100_000.0), 0).is_err());
        assert!(open(&mut a, &order(0, 1_000, 5), &quote(100_000.0, 100_000.0), 0).is_err());
    }

    #[test]
    fn leverage_above_the_market_or_below_the_minimum_size_is_refused() {
        let mut a = account();
        assert!(open(&mut a, &order(0, 1_000, 41), &quote(100_000.0, 100_000.0), 0).is_err());
        assert!(open(&mut a, &order(0, 1, 5), &quote(100_000.0, 100_000.0), 0).is_err());
    }

    #[test]
    fn a_part_close_that_would_leave_too_little_closes_it_all() {
        let mut a = account();
        // $15 of BTC: half would leave $7.50, under the $10 minimum.
        open(&mut a, &order(0, 3, 5), &quote(100_000.0, 100_000.0), 0).unwrap();
        let c = close(&mut a, &quote(100_000.0, 100_000.0), 5_000).unwrap();
        assert!(a.positions.is_empty());
        assert_eq!(c.size, 15_000);
    }

    #[test]
    fn spot_buys_average_their_cost_and_a_sell_takes_its_share() {
        let mut a = account();
        let token = Pubkey::new_unique();
        let q = |p: f64| Quote { token, decimals: 6, price: px(p), expires_at: 0 };
        // 100 tokens at $1, then 100 at $3: 200 that cost $400.
        buy(&mut a, 100_000_000, &q(1.0), 0).unwrap();
        buy(&mut a, 100_000_000, &q(3.0), 0).unwrap();
        assert_eq!(a.holdings.len(), 1);
        assert_eq!(a.holdings[0].cost, 400 * USD);
        let (back, pnl) = sell(&mut a, 50_000_000, &q(4.0)).unwrap();
        assert_eq!(back, 200 * USD);
        assert_eq!(pnl, 100 * USD as i64);
        assert_eq!(a.holdings[0].cost, 300 * USD);
        sell(&mut a, 150_000_000, &q(1.0)).unwrap();
        assert!(a.holdings.is_empty());
    }

    #[test]
    fn a_tiny_priced_token_keeps_its_precision() {
        let mut a = account();
        let q = Quote { token: Pubkey::new_unique(), decimals: 6, price: 10_000, expires_at: 0 };
        // A billion tokens at $0.00000001 is $10.
        assert_eq!(buy(&mut a, 1_000_000_000 * 1_000_000, &q, 0).unwrap(), 10 * USD);
    }
}

use anchor_lang::prelude::*;

use crate::{
    constants::*,
    error::PaperError,
    quote::{self, PredictQuote},
    state::{GlobalConfig, PredictAccount, Stake},
};

/// Opens the wallet's prediction account with $10,000. One per wallet, apart from the demo account, so predictions never spend spot or perps dollars.
#[derive(Accounts)]
pub struct UserInitPredictAccount<'info> {
    #[account(mut)]
    pub trader: Signer<'info>,
    #[account(
        init,
        payer = trader,
        space = 8 + PredictAccount::INIT_SPACE,
        seeds = [PREDICT_ACCOUNT_SEED, trader.key().as_ref()],
        bump
    )]
    pub predict_account: Account<'info, PredictAccount>,
    pub system_program: Program<'info, System>,
}

pub fn handle_user_init_predict_account(ctx: Context<UserInitPredictAccount>) -> Result<()> {
    let account = &mut ctx.accounts.predict_account;
    account.trader = ctx.accounts.trader.key();
    account.balance = STARTING_BALANCE;
    account.bump = ctx.bumps.predict_account;
    Ok(())
}

/// Starts predictions over: nothing held and $10,000. The trade count keeps going up, so a price signed before the reset cannot be used after it.
#[derive(Accounts)]
pub struct UserResetPredictAccount<'info> {
    pub trader: Signer<'info>,
    #[account(mut, seeds = [PREDICT_ACCOUNT_SEED, trader.key().as_ref()], bump = predict_account.bump, has_one = trader)]
    pub predict_account: Account<'info, PredictAccount>,
}

pub fn handle_user_reset_predict_account(ctx: Context<UserResetPredictAccount>) -> Result<()> {
    let account = &mut ctx.accounts.predict_account;
    account.stakes.clear();
    account.balance = STARTING_BALANCE;
    account.reset_count = account.reset_count.saturating_add(1);
    Ok(())
}

/// What buying or selling needs. The signed price is the ed25519 instruction right before it in the same transaction.
#[derive(Accounts)]
pub struct UserPredict<'info> {
    pub trader: Signer<'info>,
    #[account(mut, seeds = [PREDICT_ACCOUNT_SEED, trader.key().as_ref()], bump = predict_account.bump, has_one = trader)]
    pub predict_account: Account<'info, PredictAccount>,
    #[account(seeds = [GLOBAL_CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, GlobalConfig>,
    /// CHECK: the instructions sysvar, fixed by its address. The signed price is read from it.
    #[account(address = solana_instructions_sysvar::ID)]
    pub instructions: UncheckedAccount<'info>,
}

/// A prediction bought or sold.
#[event]
pub struct PredictTrade {
    pub trader: Pubkey,
    /// The app's number for the question.
    pub market: u64,
    /// 0 yes, 1 no.
    pub side: u8,
    /// 0 for a buy, 1 for a sell.
    pub action: u8,
    pub shares: u64,
    pub price: u64,
    /// Dollars spent (a buy) or received (a sell).
    pub usd: u64,
    /// For a sell: what was received less its share of the cost. Zero for a buy.
    pub realized_pnl: i64,
    pub trade_number: u64,
}

/// Shares (6 decimals) at a price per share (6 decimals), in dollars. A buy rounds up and a sell rounds down, so rounding never favours the trader.
fn value(shares: u64, price: u64, round_up: bool) -> Result<u64> {
    let product = (shares as u128) * (price as u128);
    let scale = USD as u128;
    let dollars = if round_up { product.div_ceil(scale) } else { product / scale };
    u64::try_from(dollars).map_err(|_| error!(PaperError::MathOverflow))
}

fn verify(a: &UserPredict, program_id: &Pubkey, action: u8, quote: &PredictQuote, now: i64) -> Result<()> {
    quote::verify_predict(&a.instructions.to_account_info(), program_id, &a.config.price_signer, &a.trader.key(), action, quote, a.predict_account.trade_count, now)
}

pub fn handle_user_buy_predict(ctx: Context<UserPredict>, shares: u64, quote: PredictQuote) -> Result<()> {
    let program_id = *ctx.program_id;
    let a = ctx.accounts;
    let now = Clock::get()?.unix_timestamp;
    verify(a, &program_id, 0, &quote, now)?;
    let account = &mut a.predict_account;
    let cost = value(shares, quote.price, true)?;
    require!(shares > 0 && cost > 0, PaperError::InvalidAmount);
    require!(account.balance >= cost, PaperError::InsufficientBalance);
    match account.stakes.iter_mut().find(|s| s.market == quote.market && s.side == quote.side) {
        Some(s) => {
            s.shares = s.shares.checked_add(shares).ok_or(PaperError::MathOverflow)?;
            s.cost = s.cost.checked_add(cost).ok_or(PaperError::MathOverflow)?;
        }
        None => {
            require!(account.stakes.len() < MAX_STAKES as usize, PaperError::TooManyPositions);
            account.stakes.push(Stake { market: quote.market, side: quote.side, shares, cost, opened_at: now });
        }
    }
    account.balance -= cost;
    let trade_number = account.trade_count;
    account.trade_count = trade_number.checked_add(1).ok_or(PaperError::MathOverflow)?;
    emit!(PredictTrade { trader: account.trader, market: quote.market, side: quote.side, action: 0, shares, price: quote.price, usd: cost, realized_pnl: 0, trade_number });
    Ok(())
}

pub fn handle_user_sell_predict(ctx: Context<UserPredict>, shares: u64, quote: PredictQuote) -> Result<()> {
    let program_id = *ctx.program_id;
    let a = ctx.accounts;
    let now = Clock::get()?.unix_timestamp;
    verify(a, &program_id, 1, &quote, now)?;
    let account = &mut a.predict_account;
    let index = account.stakes.iter().position(|s| s.market == quote.market && s.side == quote.side).ok_or(PaperError::PositionNotFound)?;
    let held = account.stakes[index].clone();
    require!(shares > 0, PaperError::InvalidAmount);
    require!(shares <= held.shares, PaperError::InsufficientTokens);
    let proceeds = value(shares, quote.price, false)?;
    require!(proceeds > 0, PaperError::InvalidAmount);
    let cost = u64::try_from((held.cost as u128) * (shares as u128) / (held.shares as u128)).map_err(|_| error!(PaperError::MathOverflow))?;
    if shares == held.shares {
        account.stakes.remove(index);
    } else {
        account.stakes[index].shares -= shares;
        account.stakes[index].cost -= cost;
    }
    account.balance = account.balance.checked_add(proceeds).ok_or(PaperError::MathOverflow)?;
    let trade_number = account.trade_count;
    account.trade_count = trade_number.checked_add(1).ok_or(PaperError::MathOverflow)?;
    let realized_pnl = proceeds as i64 - cost as i64;
    emit!(PredictTrade { trader: account.trader, market: quote.market, side: quote.side, action: 1, shares, price: quote.price, usd: proceeds, realized_pnl, trade_number });
    Ok(())
}

/// Pays out one question's holdings once its result is known. Anyone may send it: the result is what the server signed, and the money only goes into the account's balance.
#[derive(Accounts)]
pub struct KeeperSettlePredict<'info> {
    #[account(mut, seeds = [PREDICT_ACCOUNT_SEED, predict_account.trader.as_ref()], bump = predict_account.bump)]
    pub predict_account: Account<'info, PredictAccount>,
    #[account(seeds = [GLOBAL_CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, GlobalConfig>,
    /// CHECK: the instructions sysvar, fixed by its address. The signed result is read from it.
    #[account(address = solana_instructions_sysvar::ID)]
    pub instructions: UncheckedAccount<'info>,
}

#[event]
pub struct PredictSettled {
    pub trader: Pubkey,
    pub market: u64,
    /// 0 yes won, 1 no won, 2 called off (each share pays half a dollar).
    pub outcome: u8,
    pub payout: u64,
    pub realized_pnl: i64,
}

pub fn handle_keeper_settle_predict(ctx: Context<KeeperSettlePredict>, market: u64, outcome: u8, expires_at: i64) -> Result<()> {
    let program_id = *ctx.program_id;
    let a = ctx.accounts;
    let now = Clock::get()?.unix_timestamp;
    let trader = a.predict_account.trader;
    require!(outcome <= 2, PaperError::InvalidQuote);
    quote::verify_result(&a.instructions.to_account_info(), &program_id, &a.config.price_signer, &trader, market, outcome, expires_at, now)?;
    let account = &mut a.predict_account;
    let mut payout = 0u64;
    let mut cost = 0u64;
    let before = account.stakes.len();
    account.stakes.retain(|s| {
        if s.market != market {
            return true;
        }
        let per_share = if outcome == 2 { USD / 2 } else if outcome == s.side { USD } else { 0 };
        payout = payout.saturating_add(((s.shares as u128) * (per_share as u128) / (USD as u128)) as u64);
        cost = cost.saturating_add(s.cost);
        false
    });
    require!(account.stakes.len() < before, PaperError::PositionNotFound);
    account.balance = account.balance.checked_add(payout).ok_or(PaperError::MathOverflow)?;
    emit!(PredictSettled { trader, market, outcome, payout, realized_pnl: payout as i64 - cost as i64 });
    Ok(())
}

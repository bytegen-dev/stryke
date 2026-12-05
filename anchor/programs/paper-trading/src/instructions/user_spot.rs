use anchor_lang::prelude::*;

use crate::{
    constants::*,
    engine,
    error::PaperError,
    quote::{self, Quote, Side},
    state::{DemoAccount, GlobalConfig},
};

/// What a spot trade needs. The signed price is the ed25519 instruction right before it in the same transaction.
#[derive(Accounts)]
pub struct UserSpot<'info> {
    pub trader: Signer<'info>,
    #[account(
        mut,
        seeds = [DEMO_ACCOUNT_SEED, trader.key().as_ref()],
        bump = demo_account.bump,
        has_one = trader
    )]
    pub demo_account: Account<'info, DemoAccount>,
    #[account(seeds = [GLOBAL_CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, GlobalConfig>,
    /// CHECK: the instructions sysvar, fixed by its address. The signed price is read from it.
    #[account(address = solana_instructions_sysvar::ID)]
    pub instructions: UncheckedAccount<'info>,
}

/// A spot trade that happened, for the app to show and total.
#[event]
pub struct SpotTrade {
    pub trader: Pubkey,
    pub token: Pubkey,
    /// 0 for a buy, 1 for a sell.
    pub side: u8,
    pub amount: u64,
    pub price: u64,
    pub decimals: u8,
    /// Dollars spent (a buy) or received (a sell).
    pub usd: u64,
    /// For a sell: what was received less its share of the cost. Zero for a buy.
    pub realized_pnl: i64,
    pub trade_number: u64,
}

fn trade(ctx: Context<UserSpot>, side: Side, amount: u64, quote: Quote) -> Result<()> {
    let a = ctx.accounts;
    let now = Clock::get()?.unix_timestamp;
    let account = &mut a.demo_account;
    let trade_number = account.trade_count;
    quote::verify_spot(&a.instructions.to_account_info(), ctx.program_id, &a.config.price_signer, &a.trader.key(), side, &quote, trade_number, now)?;
    let (usd, realized_pnl) = match side {
        Side::Buy => (engine::buy(account, amount, &quote, now)?, 0),
        Side::Sell => engine::sell(account, amount, &quote)?,
    };
    account.trade_count = trade_number.checked_add(1).ok_or(PaperError::MathOverflow)?;
    emit!(SpotTrade { trader: account.trader, token: quote.token, side: side as u8, amount, price: quote.price, decimals: quote.decimals, usd, realized_pnl, trade_number });
    Ok(())
}

pub fn handle_user_buy(ctx: Context<UserSpot>, amount: u64, quote: Quote) -> Result<()> {
    trade(ctx, Side::Buy, amount, quote)
}

pub fn handle_user_sell(ctx: Context<UserSpot>, amount: u64, quote: Quote) -> Result<()> {
    trade(ctx, Side::Sell, amount, quote)
}

use anchor_lang::prelude::*;

use crate::{constants::*, state::DemoAccount};

/// Opens the wallet's demo account with $10,000 for spot and $10,000 for perps. One per wallet.
#[derive(Accounts)]
pub struct UserInitDemoAccount<'info> {
    #[account(mut)]
    pub trader: Signer<'info>,
    #[account(
        init,
        payer = trader,
        space = 8 + DemoAccount::INIT_SPACE,
        seeds = [DEMO_ACCOUNT_SEED, trader.key().as_ref()],
        bump
    )]
    pub demo_account: Account<'info, DemoAccount>,
    pub system_program: Program<'info, System>,
}

pub fn handle_user_init_demo_account(ctx: Context<UserInitDemoAccount>) -> Result<()> {
    let account = &mut ctx.accounts.demo_account;
    account.trader = ctx.accounts.trader.key();
    account.balance = STARTING_BALANCE;
    account.perp_balance = STARTING_BALANCE;
    account.perps_funded = true;
    account.bump = ctx.bumps.demo_account;
    Ok(())
}

/// The account was started over.
#[event]
pub struct DemoReset {
    pub trader: Pubkey,
    pub reset_count: u32,
}

/// Starts the demo account over: every holding and position goes, and spot and perps are $10,000 each again. The trade count keeps going up, so a price signed before the reset
/// cannot be used after it.
#[derive(Accounts)]
pub struct UserResetDemoAccount<'info> {
    pub trader: Signer<'info>,
    #[account(
        mut,
        seeds = [DEMO_ACCOUNT_SEED, trader.key().as_ref()],
        bump = demo_account.bump,
        has_one = trader
    )]
    pub demo_account: Account<'info, DemoAccount>,
}

pub fn handle_user_reset_demo_account(ctx: Context<UserResetDemoAccount>) -> Result<()> {
    let account = &mut ctx.accounts.demo_account;
    account.holdings.clear();
    account.positions.clear();
    account.balance = STARTING_BALANCE;
    account.perp_balance = STARTING_BALANCE;
    account.perps_funded = true;
    account.reset_count = account.reset_count.saturating_add(1);
    emit!(DemoReset { trader: account.trader, reset_count: account.reset_count });
    Ok(())
}

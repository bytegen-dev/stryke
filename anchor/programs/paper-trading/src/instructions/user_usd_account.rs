use anchor_lang::prelude::*;

use crate::{constants::*, state::PaperAccount};

/// Opens the wallet's pUSD account with the starting balance, beside its paper SOL one. One per wallet.
#[derive(Accounts)]
pub struct UserInitUsdAccount<'info> {
    #[account(mut)]
    pub trader: Signer<'info>,
    #[account(
        init,
        payer = trader,
        space = 8 + PaperAccount::INIT_SPACE,
        seeds = [PAPER_USD_ACCOUNT_SEED, trader.key().as_ref()],
        bump
    )]
    pub paper_account: Account<'info, PaperAccount>,
    pub system_program: Program<'info, System>,
}

pub fn handle_user_init_usd_account(ctx: Context<UserInitUsdAccount>) -> Result<()> {
    let account = &mut ctx.accounts.paper_account;
    account.trader = ctx.accounts.trader.key();
    account.balance_lamports = STARTING_BALANCE_USD;
    account.bump = ctx.bumps.paper_account;
    Ok(())
}

/// Starts the pUSD account over: closes every open lot and refills the balance. The trade count keeps going up, so a price signed before the reset cannot be used after it.
#[derive(Accounts)]
pub struct UserResetUsdAccount<'info> {
    pub trader: Signer<'info>,
    #[account(
        mut,
        seeds = [PAPER_USD_ACCOUNT_SEED, trader.key().as_ref()],
        bump = paper_account.bump,
        has_one = trader
    )]
    pub paper_account: Account<'info, PaperAccount>,
}

pub fn handle_user_reset_usd_account(ctx: Context<UserResetUsdAccount>) -> Result<()> {
    let account = &mut ctx.accounts.paper_account;
    account.lots.clear();
    account.balance_lamports = STARTING_BALANCE_USD;
    account.reset_count = account.reset_count.saturating_add(1);
    Ok(())
}

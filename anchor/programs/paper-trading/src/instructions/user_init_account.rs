use anchor_lang::prelude::*;

use crate::{constants::*, state::PaperAccount};

/// Opens a paper account with the starting balance. One per wallet.
#[derive(Accounts)]
pub struct UserInitAccount<'info> {
    #[account(mut)]
    pub trader: Signer<'info>,
    #[account(
        init,
        payer = trader,
        space = 8 + PaperAccount::INIT_SPACE,
        seeds = [PAPER_ACCOUNT_SEED, trader.key().as_ref()],
        bump
    )]
    pub paper_account: Account<'info, PaperAccount>,
    pub system_program: Program<'info, System>,
}

pub fn handle_user_init_account(ctx: Context<UserInitAccount>) -> Result<()> {
    let account = &mut ctx.accounts.paper_account;
    account.trader = ctx.accounts.trader.key();
    account.balance_lamports = STARTING_BALANCE_LAMPORTS;
    account.bump = ctx.bumps.paper_account;
    Ok(())
}

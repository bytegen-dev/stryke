use anchor_lang::prelude::*;

use crate::{constants::*, state::PaperAccount};

/// Starts over: closes every open lot and refills the balance. The trade count keeps going up, so a price signed before the reset cannot be used after it.
#[derive(Accounts)]
pub struct UserResetAccount<'info> {
    pub trader: Signer<'info>,
    #[account(
        mut,
        seeds = [PAPER_ACCOUNT_SEED, trader.key().as_ref()],
        bump = paper_account.bump,
        has_one = trader
    )]
    pub paper_account: Account<'info, PaperAccount>,
}

pub fn handle_user_reset_account(ctx: Context<UserResetAccount>) -> Result<()> {
    let account = &mut ctx.accounts.paper_account;
    account.lots.clear();
    account.balance_lamports = STARTING_BALANCE_LAMPORTS;
    account.reset_count = account.reset_count.saturating_add(1);
    Ok(())
}

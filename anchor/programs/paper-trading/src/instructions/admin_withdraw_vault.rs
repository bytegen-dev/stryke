use anchor_lang::prelude::*;
use anchor_lang::system_program::{self, Transfer};

use crate::{constants::*, error::PaperError, state::GlobalConfig};

/// Takes test SOL back out of the vault, so what was put in is never stuck there. Only the admin can.
#[derive(Accounts)]
pub struct AdminWithdrawVault<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(seeds = [GLOBAL_CONFIG_SEED], bump = config.bump, has_one = admin @ PaperError::NotAdmin)]
    pub config: Account<'info, GlobalConfig>,
    #[account(mut, seeds = [VAULT_SEED], bump)]
    pub vault: SystemAccount<'info>,
    pub system_program: Program<'info, System>,
}

pub fn handle_admin_withdraw_vault(ctx: Context<AdminWithdrawVault>, lamports: u64) -> Result<()> {
    require!(lamports > 0, PaperError::InvalidAmount);
    let keep = Rent::get()?.minimum_balance(0);
    let left = ctx.accounts.vault.lamports().checked_sub(lamports).ok_or(PaperError::VaultTooLow)?;
    require!(left >= keep, PaperError::VaultTooLow);

    let seeds: &[&[u8]] = &[VAULT_SEED, &[ctx.bumps.vault]];
    system_program::transfer(
        CpiContext::new_with_signer(system_program::ID, Transfer { from: ctx.accounts.vault.to_account_info(), to: ctx.accounts.admin.to_account_info() }, &[seeds]),
        lamports,
    )
}

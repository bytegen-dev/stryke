use anchor_lang::prelude::*;
use anchor_lang::system_program::{self, Transfer};

use crate::{
    constants::*,
    error::PaperError,
    quote,
    state::{ClaimRecord, GlobalConfig},
};

/// Gives a wallet its test SOL from the vault, once. The server has checked the person (they signed in and signed a message with the wallet) and approved this one wallet
/// with its key: that approval is the ed25519 instruction right before this one. The fee and the claim record's rent are paid by `payer`, because a new wallet holds
/// nothing to pay with: it needs no signature on the chain.
#[derive(Accounts)]
pub struct UserClaimTestSol<'info> {
    #[account(mut)]
    pub payer: Signer<'info>,
    /// The wallet that receives the test SOL, and that the approval names.
    #[account(mut)]
    pub trader: SystemAccount<'info>,
    #[account(
        init,
        payer = payer,
        space = 8 + ClaimRecord::INIT_SPACE,
        seeds = [CLAIM_SEED, trader.key().as_ref()],
        bump
    )]
    pub claim_record: Account<'info, ClaimRecord>,
    /// The vault: a plain account at a fixed address that the program alone can send from. Anyone can add to it by sending SOL there.
    #[account(mut, seeds = [VAULT_SEED], bump)]
    pub vault: SystemAccount<'info>,
    /// Written to: the daily window of claims lives here.
    #[account(mut, seeds = [GLOBAL_CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, GlobalConfig>,
    /// CHECK: the instructions sysvar, fixed by its address. The server's approval is read from it.
    #[account(address = solana_instructions_sysvar::ID)]
    pub instructions: UncheckedAccount<'info>,
    pub system_program: Program<'info, System>,
}

pub fn handle_user_claim_test_sol(ctx: Context<UserClaimTestSol>, expires_at: i64) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    quote::verify_claim(&ctx.accounts.instructions.to_account_info(), ctx.program_id, &ctx.accounts.config.price_signer, &ctx.accounts.trader.key(), expires_at, now)?;

    // Not to the vault itself: nothing would move, but a record would be made for it.
    require_keys_neq!(ctx.accounts.trader.key(), ctx.accounts.vault.key(), PaperError::InvalidRecipient);

    // The day's limit, over everyone. A window that has run its day starts again from now.
    let config = &mut ctx.accounts.config;
    if now.saturating_sub(config.claims_window_start) >= CLAIM_WINDOW_SECS {
        config.claims_window_start = now;
        config.claims_in_window = 0;
    }
    require!(config.claims_in_window < DAILY_CLAIM_LIMIT, PaperError::ClaimLimitReached);
    config.claims_in_window += 1;

    // An account holding no data may not be left with less than the rent minimum (but nothing): the vault keeps that much.
    let keep = Rent::get()?.minimum_balance(0);
    require!(ctx.accounts.vault.lamports() >= CLAIM_LAMPORTS.checked_add(keep).ok_or(PaperError::MathOverflow)?, PaperError::VaultTooLow);

    let seeds: &[&[u8]] = &[VAULT_SEED, &[ctx.bumps.vault]];
    system_program::transfer(
        CpiContext::new_with_signer(
            system_program::ID,
            Transfer { from: ctx.accounts.vault.to_account_info(), to: ctx.accounts.trader.to_account_info() },
            &[seeds],
        ),
        CLAIM_LAMPORTS,
    )?;

    let record = &mut ctx.accounts.claim_record;
    record.trader = ctx.accounts.trader.key();
    record.claimed_at = now;
    record.lamports = CLAIM_LAMPORTS;
    record.bump = ctx.bumps.claim_record;
    Ok(())
}

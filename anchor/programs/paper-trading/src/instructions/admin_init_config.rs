use anchor_lang::prelude::*;

use crate::{constants::*, error::PaperError, state::GlobalConfig};

/// Creates the config. Only the program's upgrade authority can, so nobody can race the deployer to become the admin.
#[derive(Accounts)]
pub struct AdminInitConfig<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(
        init,
        payer = authority,
        space = 8 + GlobalConfig::INIT_SPACE,
        seeds = [GLOBAL_CONFIG_SEED],
        bump
    )]
    pub config: Account<'info, GlobalConfig>,
    #[account(constraint = program.programdata_address()? == Some(program_data.key()))]
    pub program: Program<'info, crate::program::PaperTrading>,
    #[account(constraint = program_data.upgrade_authority_address == Some(authority.key()) @ PaperError::NotUpgradeAuthority)]
    pub program_data: Account<'info, ProgramData>,
    pub system_program: Program<'info, System>,
}

pub fn handle_admin_init_config(ctx: Context<AdminInitConfig>, price_signer: Pubkey) -> Result<()> {
    require_keys_neq!(price_signer, Pubkey::default(), PaperError::InvalidPriceSigner);
    let config = &mut ctx.accounts.config;
    config.admin = ctx.accounts.authority.key();
    config.price_signer = price_signer;
    config.bump = ctx.bumps.config;
    Ok(())
}

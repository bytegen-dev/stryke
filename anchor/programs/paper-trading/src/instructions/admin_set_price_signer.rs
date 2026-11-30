use anchor_lang::prelude::*;

use crate::{constants::*, error::PaperError, state::GlobalConfig};

/// Changes the key a price must be signed by (for example to rotate the server's key).
#[derive(Accounts)]
pub struct AdminSetPriceSigner<'info> {
    pub admin: Signer<'info>,
    #[account(
        mut,
        seeds = [GLOBAL_CONFIG_SEED],
        bump = config.bump,
        has_one = admin @ PaperError::NotAdmin
    )]
    pub config: Account<'info, GlobalConfig>,
}

pub fn handle_admin_set_price_signer(ctx: Context<AdminSetPriceSigner>, price_signer: Pubkey) -> Result<()> {
    require_keys_neq!(price_signer, Pubkey::default(), PaperError::InvalidPriceSigner);
    ctx.accounts.config.price_signer = price_signer;
    Ok(())
}

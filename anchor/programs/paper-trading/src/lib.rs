//! Replay paper trading: a practice account per wallet, on devnet only. Balances and positions are numbers kept in program accounts, so no real money moves.
//! Prices come from outside the chain (devnet has no real markets), signed by the app's server and checked here.

pub mod constants;
pub mod error;
pub mod instructions;
pub mod state;

use anchor_lang::prelude::*;

pub use constants::*;
pub use instructions::*;
pub use state::*;

declare_id!("CK5tcBAbDEuygUUD1VeCnaW9duBAp9PhLhhVey6PmPVz");

#[program]
pub mod paper_trading {
    use super::*;

    pub fn admin_init_config(ctx: Context<AdminInitConfig>, price_signer: Pubkey) -> Result<()> {
        instructions::admin_init_config::handle_admin_init_config(ctx, price_signer)
    }

    pub fn admin_set_price_signer(ctx: Context<AdminSetPriceSigner>, price_signer: Pubkey) -> Result<()> {
        instructions::admin_set_price_signer::handle_admin_set_price_signer(ctx, price_signer)
    }

    pub fn user_init_account(ctx: Context<UserInitAccount>) -> Result<()> {
        instructions::user_init_account::handle_user_init_account(ctx)
    }

    pub fn user_reset_account(ctx: Context<UserResetAccount>) -> Result<()> {
        instructions::user_reset_account::handle_user_reset_account(ctx)
    }
}

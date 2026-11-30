//! Replay paper trading: a practice account per wallet, on devnet only. Balances and positions are numbers kept in program accounts, so no real money moves.
//! Prices come from outside the chain (devnet has no real markets), signed by the app's server and checked here.

pub mod constants;
pub mod error;
pub mod instructions;
pub mod quote;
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

    /// Buys `token_amount` (in the token's smallest unit) at the signed price. The ed25519 instruction with the price comes right before this one.
    pub fn user_buy_token(ctx: Context<UserTrade>, token_amount: u64, quote: quote::Quote) -> Result<()> {
        instructions::user_trade::handle_user_buy_token(ctx, token_amount, quote)
    }

    /// Sells `token_amount` at the signed price, using the oldest lots first.
    pub fn user_sell_token(ctx: Context<UserTrade>, token_amount: u64, quote: quote::Quote) -> Result<()> {
        instructions::user_trade::handle_user_sell_token(ctx, token_amount, quote)
    }

    pub fn user_reset_account(ctx: Context<UserResetAccount>) -> Result<()> {
        instructions::user_reset_account::handle_user_reset_account(ctx)
    }
}

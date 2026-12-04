//! Replay paper trading: practice accounts per wallet (paper SOL, and pUSD for tokens on other chains), on devnet only. Balances and positions are numbers kept in program accounts, so no real money moves.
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

    /// Takes `lamports` back out of the vault, to the admin.
    pub fn admin_withdraw_vault(ctx: Context<AdminWithdrawVault>, lamports: u64) -> Result<()> {
        instructions::admin_withdraw_vault::handle_admin_withdraw_vault(ctx, lamports)
    }

    /// Gives the wallet its test SOL from the vault, once. The server's approval (an ed25519 instruction naming the wallet and `expires_at`) comes right before this one.
    pub fn user_claim_test_sol(ctx: Context<UserClaimTestSol>, expires_at: i64) -> Result<()> {
        instructions::user_claim_test_sol::handle_user_claim_test_sol(ctx, expires_at)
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

    /// Opens the wallet's pUSD account (10,000 pUSD), for tokens priced in dollars on other chains.
    pub fn user_init_usd_account(ctx: Context<UserInitUsdAccount>) -> Result<()> {
        instructions::user_usd_account::handle_user_init_usd_account(ctx)
    }

    /// Buys `token_amount` from the pUSD account at the signed price (signed under the pUSD tag).
    pub fn user_buy_token_usd(ctx: Context<UserTradeUsd>, token_amount: u64, quote: quote::Quote) -> Result<()> {
        instructions::user_trade::handle_user_buy_token_usd(ctx, token_amount, quote)
    }

    /// Sells `token_amount` from the pUSD account, oldest lots first.
    pub fn user_sell_token_usd(ctx: Context<UserTradeUsd>, token_amount: u64, quote: quote::Quote) -> Result<()> {
        instructions::user_trade::handle_user_sell_token_usd(ctx, token_amount, quote)
    }

    pub fn user_reset_usd_account(ctx: Context<UserResetUsdAccount>) -> Result<()> {
        instructions::user_usd_account::handle_user_reset_usd_account(ctx)
    }
}

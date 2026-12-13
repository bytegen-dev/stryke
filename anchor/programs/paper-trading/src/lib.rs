//! Stryke's demo account: practice dollars per wallet, for spot tokens and Hyperliquid's perps together, on devnet only. Balances and positions are numbers kept in a
//! program account, so no real money moves. Prices come from outside the chain (devnet has no real markets), signed by the app's server and checked here.

pub mod constants;
pub mod engine;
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

    /// Opens the wallet's demo account with $10,000.
    pub fn user_init_demo_account(ctx: Context<UserInitDemoAccount>) -> Result<()> {
        instructions::user_demo_account::handle_user_init_demo_account(ctx)
    }

    /// Starts the demo account over at $10,000, with nothing held or open.
    pub fn user_reset_demo_account(ctx: Context<UserResetDemoAccount>) -> Result<()> {
        instructions::user_demo_account::handle_user_reset_demo_account(ctx)
    }

    /// Buys `amount` (in the token's smallest unit) at the signed price. The ed25519 instruction with the price comes right before this one.
    pub fn user_buy(ctx: Context<UserSpot>, amount: u64, quote: quote::Quote) -> Result<()> {
        instructions::user_spot::handle_user_buy(ctx, amount, quote)
    }

    /// Sells `amount` at the signed price.
    pub fn user_sell(ctx: Context<UserSpot>, amount: u64, quote: quote::Quote) -> Result<()> {
        instructions::user_spot::handle_user_sell(ctx, amount, quote)
    }

    /// Opens a perp position (side 0 long, 1 short) with `margin` dollars at `leverage`, or adds to the one on that market. `stop_px` 0 is no stop.
    pub fn user_open_perp(ctx: Context<UserPerp>, side: u8, margin: u64, leverage: u8, stop_px: u64, trims: Vec<Trim>, quote: quote::PerpQuote) -> Result<()> {
        instructions::user_perp::handle_user_open_perp(ctx, side, margin, leverage, stop_px, trims, quote)
    }

    /// Closes `fraction_bps` (10,000 is all) of the position on the quote's market.
    pub fn user_close_perp(ctx: Context<UserPerp>, fraction_bps: u16, quote: quote::PerpQuote) -> Result<()> {
        instructions::user_perp::handle_user_close_perp(ctx, fraction_bps, quote)
    }

    /// Changes a position's stop (0 removes it) and take profits.
    pub fn user_set_perp_exits(ctx: Context<UserSetPerpExits>, market: [u8; 32], stop_px: u64, trims: Vec<Trim>) -> Result<()> {
        instructions::user_perp::handle_user_set_perp_exits(ctx, market, stop_px, trims)
    }

    /// Opens the wallet's prediction account with $10,000.
    pub fn user_init_predict_account(ctx: Context<UserInitPredictAccount>) -> Result<()> {
        instructions::user_predict::handle_user_init_predict_account(ctx)
    }

    /// Starts predictions over at $10,000, with nothing held.
    pub fn user_reset_predict_account(ctx: Context<UserResetPredictAccount>) -> Result<()> {
        instructions::user_predict::handle_user_reset_predict_account(ctx)
    }

    /// Buys `shares` (6 decimals) of a side of a question at the signed price.
    pub fn user_buy_predict(ctx: Context<UserPredict>, shares: u64, quote: quote::PredictQuote) -> Result<()> {
        instructions::user_predict::handle_user_buy_predict(ctx, shares, quote)
    }

    /// Sells `shares` at the signed price.
    pub fn user_sell_predict(ctx: Context<UserPredict>, shares: u64, quote: quote::PredictQuote) -> Result<()> {
        instructions::user_predict::handle_user_sell_predict(ctx, shares, quote)
    }

    /// Pays out a question's holdings at the signed result. Anyone may send it.
    pub fn keeper_settle_predict(ctx: Context<KeeperSettlePredict>, market: u64, outcome: u8, expires_at: i64) -> Result<()> {
        instructions::user_predict::handle_keeper_settle_predict(ctx, market, outcome, expires_at)
    }

    /// Settles one position with prices the server signed: funding, liquidation, the stop and take profits. Anyone may send it.
    pub fn keeper_settle_perp(ctx: Context<KeeperSettlePerp>, quote: quote::PerpQuote) -> Result<()> {
        instructions::user_perp::handle_keeper_settle_perp(ctx, quote)
    }
}

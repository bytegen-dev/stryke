use anchor_lang::prelude::*;

use crate::{
    constants::*,
    error::PaperError,
    quote::{self, Quote, Side},
    state::{GlobalConfig, Lot, PaperAccount},
};

/// What a trade needs. The signed price is the ed25519 instruction right before it in the same transaction.
#[derive(Accounts)]
pub struct UserTrade<'info> {
    pub trader: Signer<'info>,
    #[account(
        mut,
        seeds = [PAPER_ACCOUNT_SEED, trader.key().as_ref()],
        bump = paper_account.bump,
        has_one = trader
    )]
    pub paper_account: Account<'info, PaperAccount>,
    #[account(seeds = [GLOBAL_CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, GlobalConfig>,
    /// CHECK: the instructions sysvar, fixed by its address. The signed price is read from it.
    #[account(address = solana_instructions_sysvar::ID)]
    pub instructions: UncheckedAccount<'info>,
}

/// A trade that happened, for the app to show and total.
#[event]
pub struct TradeMade {
    pub trader: Pubkey,
    pub mint: Pubkey,
    /// 0 for a buy, 1 for a sell.
    pub side: u8,
    pub token_amount: u64,
    pub price_lamports: u64,
    pub decimals: u8,
    /// Paper lamports spent (a buy) or received (a sell).
    pub lamports: u64,
    /// For a sell: what was received minus what the tokens cost. Zero for a buy.
    pub realized_pnl_lamports: i64,
    pub trade_number: u64,
}

/// `token_amount` at `price_lamports` per whole token, in lamports. A buy rounds up and a sell rounds down, so rounding never favours the trader.
fn value(token_amount: u64, quote: &Quote, round_up: bool) -> Result<u64> {
    let scale = 10u128.pow(quote.decimals as u32);
    let product = (token_amount as u128).checked_mul(quote.price_lamports as u128).ok_or(PaperError::MathOverflow)?;
    let lamports = if round_up { product.checked_add(scale - 1).ok_or(PaperError::MathOverflow)? / scale } else { product / scale };
    u64::try_from(lamports).map_err(|_| error!(PaperError::MathOverflow))
}

/// Every lot already held of the quote's token has the quote's decimals.
fn same_decimals(lots: &[Lot], quote: &Quote) -> bool {
    lots.iter().filter(|l| l.mint == quote.mint).all(|l| l.decimals == quote.decimals)
}

fn check_quote(ctx: &Context<UserTrade>, side: Side, quote: &Quote) -> Result<()> {
    let trader = ctx.accounts.trader.key();
    let trade = quote::Trade {
        program_id: ctx.program_id,
        price_signer: &ctx.accounts.config.price_signer,
        trader: &trader,
        side,
        trade_number: ctx.accounts.paper_account.trade_count,
        now: Clock::get()?.unix_timestamp,
    };
    quote::verify(&ctx.accounts.instructions.to_account_info(), &trade, quote)
}

pub fn handle_user_buy_token(ctx: Context<UserTrade>, token_amount: u64, quote: Quote) -> Result<()> {
    require!(token_amount > 0, PaperError::InvalidAmount);
    check_quote(&ctx, Side::Buy, &quote)?;
    let cost = value(token_amount, &quote, true)?;
    require!(cost > 0, PaperError::InvalidAmount);

    let account = &mut ctx.accounts.paper_account;
    require!(account.balance_lamports >= cost, PaperError::InsufficientBalance);
    require!(account.lots.len() < MAX_LOTS as usize, PaperError::TooManyLots);
    require!(same_decimals(&account.lots, &quote), PaperError::DecimalsMismatch);

    account.balance_lamports -= cost;
    account.lots.push(Lot { mint: quote.mint, token_amount, cost_lamports: cost, opened_at: Clock::get()?.unix_timestamp, decimals: quote.decimals });
    let trade_number = account.trade_count;
    account.trade_count = trade_number.checked_add(1).ok_or(PaperError::MathOverflow)?;

    emit!(TradeMade {
        trader: account.trader,
        mint: quote.mint,
        side: Side::Buy as u8,
        token_amount,
        price_lamports: quote.price_lamports,
        decimals: quote.decimals,
        lamports: cost,
        realized_pnl_lamports: 0,
        trade_number,
    });
    Ok(())
}

pub fn handle_user_sell_token(ctx: Context<UserTrade>, token_amount: u64, quote: Quote) -> Result<()> {
    require!(token_amount > 0, PaperError::InvalidAmount);
    check_quote(&ctx, Side::Sell, &quote)?;
    let proceeds = value(token_amount, &quote, false)?;
    require!(proceeds > 0, PaperError::InvalidAmount);

    let account = &mut ctx.accounts.paper_account;
    require!(same_decimals(&account.lots, &quote), PaperError::DecimalsMismatch);
    let held: u128 = account.lots.iter().filter(|l| l.mint == quote.mint).map(|l| l.token_amount as u128).sum();
    require!(held >= token_amount as u128, PaperError::InsufficientTokens);

    // First in, first out: use the oldest lots of this token first. A lot used in part gives up its share of the cost, rounded down, so what is left keeps the rest.
    let mut remaining = token_amount;
    let mut cost_basis: u64 = 0;
    for lot in account.lots.iter_mut().filter(|l| l.mint == quote.mint) {
        if remaining == 0 {
            break;
        }
        let take = remaining.min(lot.token_amount);
        let part = if take == lot.token_amount {
            lot.cost_lamports
        } else {
            u64::try_from(lot.cost_lamports as u128 * take as u128 / lot.token_amount as u128).map_err(|_| error!(PaperError::MathOverflow))?
        };
        lot.token_amount -= take;
        lot.cost_lamports -= part;
        cost_basis = cost_basis.checked_add(part).ok_or(PaperError::MathOverflow)?;
        remaining -= take;
    }
    account.lots.retain(|l| l.token_amount > 0);

    account.balance_lamports = account.balance_lamports.checked_add(proceeds).ok_or(PaperError::MathOverflow)?;
    let trade_number = account.trade_count;
    account.trade_count = trade_number.checked_add(1).ok_or(PaperError::MathOverflow)?;

    let pnl = i64::try_from(proceeds as i128 - cost_basis as i128).map_err(|_| error!(PaperError::MathOverflow))?;
    emit!(TradeMade {
        trader: account.trader,
        mint: quote.mint,
        side: Side::Sell as u8,
        token_amount,
        price_lamports: quote.price_lamports,
        decimals: quote.decimals,
        lamports: proceeds,
        realized_pnl_lamports: pnl,
        trade_number,
    });
    Ok(())
}

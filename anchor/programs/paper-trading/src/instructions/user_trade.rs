use anchor_lang::prelude::*;

use crate::{
    constants::*,
    error::PaperError,
    quote::{self, Book, Quote, Side},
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

/// Checks the signed price right before this instruction is for this trade in this account (`book`), by this trader, as its next trade, and still fresh.
fn check_quote(program_id: &Pubkey, config: &GlobalConfig, trader: &Pubkey, account: &PaperAccount, instructions: &AccountInfo, book: Book, side: Side, quote: &Quote) -> Result<()> {
    let trade = quote::Trade { book, program_id, price_signer: &config.price_signer, trader, side, trade_number: account.trade_count, now: Clock::get()?.unix_timestamp };
    quote::verify(instructions, &trade, quote)
}

/// A buy in either paper account, once its price is checked.
fn buy(account: &mut PaperAccount, token_amount: u64, quote: &Quote) -> Result<()> {
    require!(token_amount > 0, PaperError::InvalidAmount);
    let cost = value(token_amount, quote, true)?;
    require!(cost > 0, PaperError::InvalidAmount);
    require!(account.balance_lamports >= cost, PaperError::InsufficientBalance);
    require!(account.lots.len() < MAX_LOTS as usize, PaperError::TooManyLots);
    require!(same_decimals(&account.lots, quote), PaperError::DecimalsMismatch);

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

/// A sell in either paper account, once its price is checked: the oldest lots of the token first.
fn sell(account: &mut PaperAccount, token_amount: u64, quote: &Quote) -> Result<()> {
    require!(token_amount > 0, PaperError::InvalidAmount);
    let proceeds = value(token_amount, quote, false)?;
    require!(proceeds > 0, PaperError::InvalidAmount);
    require!(same_decimals(&account.lots, quote), PaperError::DecimalsMismatch);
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

pub fn handle_user_buy_token(ctx: Context<UserTrade>, token_amount: u64, quote: Quote) -> Result<()> {
    let a = ctx.accounts;
    check_quote(ctx.program_id, &a.config, &a.trader.key(), &a.paper_account, &a.instructions.to_account_info(), Book::Sol, Side::Buy, &quote)?;
    buy(&mut a.paper_account, token_amount, &quote)
}

pub fn handle_user_sell_token(ctx: Context<UserTrade>, token_amount: u64, quote: Quote) -> Result<()> {
    let a = ctx.accounts;
    check_quote(ctx.program_id, &a.config, &a.trader.key(), &a.paper_account, &a.instructions.to_account_info(), Book::Sol, Side::Sell, &quote)?;
    sell(&mut a.paper_account, token_amount, &quote)
}

/// What a trade in the pUSD account needs: the same as a paper SOL trade, with the account at the `paper-usd` seeds.
#[derive(Accounts)]
pub struct UserTradeUsd<'info> {
    pub trader: Signer<'info>,
    #[account(
        mut,
        seeds = [PAPER_USD_ACCOUNT_SEED, trader.key().as_ref()],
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

pub fn handle_user_buy_token_usd(ctx: Context<UserTradeUsd>, token_amount: u64, quote: Quote) -> Result<()> {
    let a = ctx.accounts;
    check_quote(ctx.program_id, &a.config, &a.trader.key(), &a.paper_account, &a.instructions.to_account_info(), Book::Usd, Side::Buy, &quote)?;
    buy(&mut a.paper_account, token_amount, &quote)
}

pub fn handle_user_sell_token_usd(ctx: Context<UserTradeUsd>, token_amount: u64, quote: Quote) -> Result<()> {
    let a = ctx.accounts;
    check_quote(ctx.program_id, &a.config, &a.trader.key(), &a.paper_account, &a.instructions.to_account_info(), Book::Usd, Side::Sell, &quote)?;
    sell(&mut a.paper_account, token_amount, &quote)
}

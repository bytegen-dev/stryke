use anchor_lang::prelude::*;

use crate::{
    constants::*,
    engine::{self, Closed, OpenOrder},
    error::PaperError,
    quote::{self, PerpAction, PerpQuote},
    state::{DemoAccount, GlobalConfig, Trim},
};

/// What the person's own perp order needs. The signed prices are the ed25519 instruction right before it in the same transaction.
#[derive(Accounts)]
pub struct UserPerp<'info> {
    pub trader: Signer<'info>,
    #[account(
        mut,
        seeds = [DEMO_ACCOUNT_SEED, trader.key().as_ref()],
        bump = demo_account.bump,
        has_one = trader
    )]
    pub demo_account: Account<'info, DemoAccount>,
    #[account(seeds = [GLOBAL_CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, GlobalConfig>,
    /// CHECK: the instructions sysvar, fixed by its address. The signed prices are read from it.
    #[account(address = solana_instructions_sysvar::ID)]
    pub instructions: UncheckedAccount<'info>,
}

/// A position opened, or added to.
#[event]
pub struct PerpOpened {
    pub trader: Pubkey,
    pub market: [u8; 32],
    /// 0 long, 1 short.
    pub side: u8,
    pub leverage: u8,
    pub size: u64,
    pub px: u64,
    pub margin: u64,
    pub fee: u64,
    pub trade_number: u64,
}

/// A position (or part of one) closed: by the person, by a stop, by a take profit, or by liquidation.
#[event]
pub struct PerpClosed {
    pub trader: Pubkey,
    pub market: [u8; 32],
    pub side: u8,
    pub size: u64,
    pub entry_px: u64,
    pub exit_px: u64,
    pub leverage: u8,
    pub margin_in: u64,
    /// What came back less what went in, after both fees and funding.
    pub pnl: i64,
    pub fees: u64,
    pub funding: i64,
    pub opened_at: i64,
    /// 0 closed by the person, 1 stop, 2 take profit, 3 liquidated.
    pub reason: u8,
}

/// A position's stop or take profits changed.
#[event]
pub struct PerpExitsSet {
    pub trader: Pubkey,
    pub market: [u8; 32],
    pub stop_px: u64,
    pub trims: Vec<Trim>,
}

fn emit_closed(trader: Pubkey, closed: Vec<Closed>) {
    for c in closed {
        emit!(PerpClosed {
            trader,
            market: c.market,
            side: c.side,
            size: c.size,
            entry_px: c.entry_px,
            exit_px: c.exit_px,
            leverage: c.leverage,
            margin_in: c.margin_in,
            pnl: c.pnl,
            fees: c.fees,
            funding: c.funding,
            opened_at: c.opened_at,
            reason: c.reason as u8,
        });
    }
}

/// Checks the person's signed prices for `action` as their next order, settles the market's position to now, and counts the order.
fn begin(ctx: &mut Context<UserPerp>, action: PerpAction, quote: &PerpQuote) -> Result<(u64, i64)> {
    let a = &mut ctx.accounts;
    let now = Clock::get()?.unix_timestamp;
    let number = a.demo_account.trade_count;
    quote::verify_perp(&a.instructions.to_account_info(), ctx.program_id, &a.config.price_signer, &a.trader.key(), action, quote, number, now)?;
    let closed = engine::settle(&mut a.demo_account, quote, now)?;
    emit_closed(a.demo_account.trader, closed);
    a.demo_account.trade_count = number.checked_add(1).ok_or(PaperError::MathOverflow)?;
    Ok((number, now))
}

pub fn handle_user_open_perp(mut ctx: Context<UserPerp>, side: u8, margin: u64, leverage: u8, stop_px: u64, trims: Vec<Trim>, quote: PerpQuote) -> Result<()> {
    let action = match side {
        0 => PerpAction::OpenLong,
        1 => PerpAction::OpenShort,
        _ => return err!(PaperError::InvalidAmount),
    };
    let (number, now) = begin(&mut ctx, action, &quote)?;
    let account = &mut ctx.accounts.demo_account;
    let fill = engine::open(account, &OpenOrder { market: quote.market, side, margin, leverage, stop_px, trims: &trims }, &quote, now)?;
    emit!(PerpOpened { trader: account.trader, market: quote.market, side, leverage, size: fill.size, px: fill.px, margin: fill.margin, fee: fill.fee, trade_number: number });
    Ok(())
}

pub fn handle_user_close_perp(mut ctx: Context<UserPerp>, fraction_bps: u16, quote: PerpQuote) -> Result<()> {
    require!(ctx.accounts.demo_account.positions.iter().any(|p| p.market == quote.market), PaperError::PositionNotFound);
    begin(&mut ctx, PerpAction::Close, &quote)?;
    let account = &mut ctx.accounts.demo_account;
    // Settling may already have closed it (a stop, say): then there is nothing left to close, and that is not a failure.
    if !account.positions.iter().any(|p| p.market == quote.market) {
        return Ok(());
    }
    let closed = engine::close(account, &quote, fraction_bps)?;
    emit_closed(account.trader, vec![closed]);
    Ok(())
}

/// What changing a position's exits needs: no price, since they are checked against the entry and liquidation.
#[derive(Accounts)]
pub struct UserSetPerpExits<'info> {
    pub trader: Signer<'info>,
    #[account(
        mut,
        seeds = [DEMO_ACCOUNT_SEED, trader.key().as_ref()],
        bump = demo_account.bump,
        has_one = trader
    )]
    pub demo_account: Account<'info, DemoAccount>,
}

pub fn handle_user_set_perp_exits(ctx: Context<UserSetPerpExits>, market: [u8; 32], stop_px: u64, trims: Vec<Trim>) -> Result<()> {
    let account = &mut ctx.accounts.demo_account;
    engine::set_exits(account, &market, stop_px, &trims)?;
    let p = account.positions.iter().find(|p| p.market == market).ok_or(PaperError::PositionNotFound)?;
    emit!(PerpExitsSet { trader: account.trader, market, stop_px, trims: p.trims.clone() });
    Ok(())
}

/// What the keeper's settle needs. Anyone may send it (the keeper pays the fee), with prices the server signed for this account's next settle.
#[derive(Accounts)]
pub struct KeeperSettlePerp<'info> {
    pub payer: Signer<'info>,
    #[account(
        mut,
        seeds = [DEMO_ACCOUNT_SEED, demo_account.trader.as_ref()],
        bump = demo_account.bump
    )]
    pub demo_account: Account<'info, DemoAccount>,
    #[account(seeds = [GLOBAL_CONFIG_SEED], bump = config.bump)]
    pub config: Account<'info, GlobalConfig>,
    /// CHECK: the instructions sysvar, fixed by its address. The signed prices are read from it.
    #[account(address = solana_instructions_sysvar::ID)]
    pub instructions: UncheckedAccount<'info>,
}

/// Brings one position up to now: funding, then liquidation, the stop and the take profits. The keeper sends it when one of those is due.
pub fn handle_keeper_settle_perp(ctx: Context<KeeperSettlePerp>, quote: PerpQuote) -> Result<()> {
    let a = ctx.accounts;
    let now = Clock::get()?.unix_timestamp;
    let trader = a.demo_account.trader;
    let number = a.demo_account.keeper_count;
    quote::verify_perp(&a.instructions.to_account_info(), ctx.program_id, &a.config.price_signer, &trader, PerpAction::Settle, &quote, number, now)?;
    let closed = engine::settle(&mut a.demo_account, &quote, now)?;
    emit_closed(trader, closed);
    a.demo_account.keeper_count = number.checked_add(1).ok_or(PaperError::MathOverflow)?;
    Ok(())
}

use anchor_lang::prelude::*;

use crate::constants::{MAX_HOLDINGS, MAX_POSITIONS, MAX_STAKES, MAX_TRIMS};

/// Program-wide settings: who may change them, and whose signature a price must carry. One account, at the `config` seed.
#[account]
#[derive(InitSpace)]
pub struct GlobalConfig {
    /// May change the price signer. Set once, to the program's upgrade authority, when the config is created.
    pub admin: Pubkey,
    /// The key whose ed25519 signature a price must carry (the app's server holds the private half).
    pub price_signer: Pubkey,
    pub bump: u8,
    /// When the current claim window started (seconds since 1970), and how many claims it holds. The window is a day: a claim past the daily limit is refused until it
    /// ends, so a stolen approval key or a crowd of accounts can empty the vault only so fast.
    pub claims_window_start: i64,
    pub claims_in_window: u32,
    pub _reserved: [u8; 52],
}

/// A token held in the demo account. Buying more adds to it at the average cost.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, Default, PartialEq, Eq, InitSpace)]
pub struct Holding {
    /// The token's key: a Solana token's mint, or (on an EVM chain) the chain's name in 12 bytes then its 20-byte address. Nothing is read at this address.
    pub token: Pubkey,
    /// How much is held, in the token's smallest unit.
    pub amount: u64,
    /// What it cost, in dollars with 6 decimals.
    pub cost: u64,
    /// When it was first bought, in seconds since 1970.
    pub opened_at: i64,
    pub decimals: u8,
}

/// A take profit: close `fraction_bps` (of the size the position opened with) when the mark price reaches `px`.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, Default, PartialEq, Eq, InitSpace)]
pub struct Trim {
    pub px: u64,
    pub fraction_bps: u16,
}

/// An open perp position. Margin is isolated: each position has its own, and losing it cannot touch the rest of the balance. One per market.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Debug, Default, PartialEq, Eq, InitSpace)]
pub struct PerpPosition {
    /// Hyperliquid's name for the market ("BTC", "xyz:TSLA"), in UTF-8, padded with zeros.
    pub market: [u8; 32],
    /// 0 long, 1 short.
    pub side: u8,
    pub leverage: u8,
    /// The market's size decimals: sizes are whole multiples of its smallest step.
    pub sz_decimals: u8,
    /// The maintenance margin rate in millionths: half of the margin at the market's highest leverage, as Hyperliquid has it.
    pub maintenance_ppm: u32,
    /// Coins held now, with 8 decimals, and as opened (take profits are shares of this).
    pub size: u64,
    pub size_at_open: u64,
    /// The average entry price, with 12 decimals.
    pub entry_px: u64,
    /// The margin put in, for what is still open.
    pub margin_in: u64,
    /// The margin behind it now: what was put in, less funding paid (or plus funding received).
    pub margin: i64,
    /// The opening fee, for what is still open.
    pub open_fee: u64,
    /// Funding paid so far for what is still open: positive is paid, negative received.
    pub funding: i64,
    /// The stop price, or 0 for none.
    pub stop_px: u64,
    /// Take profits still to happen, nearest first.
    #[max_len(MAX_TRIMS)]
    pub trims: Vec<Trim>,
    pub opened_at: i64,
    /// When funding was last counted, in seconds since 1970.
    pub funding_at: i64,
}

/// One wallet's demo account, at the `demo` + wallet seeds: dollars with 6 decimals, one balance for spot and another for perps. Both are numbers in this account, not real money.
#[account]
#[derive(InitSpace)]
pub struct DemoAccount {
    pub trader: Pubkey,
    /// Spot dollars: not in a holding.
    pub balance: u64,
    /// The person's orders made. A signed price names the number it is for, so it works once.
    pub trade_count: u64,
    /// The keeper's settles made, counted apart so a settle never spoils a price signed for an order in flight.
    pub keeper_count: u64,
    pub reset_count: u32,
    pub bump: u8,
    /// Perps dollars: not behind a position. Kept apart from spot, so a loss on one never spends the other.
    pub perp_balance: u64,
    /// Whether `perp_balance` has been given its start. An account opened before perps had their own balance has these bytes at zero: its perps balance is started
    /// the first time it trades perps (see `engine::fund_perps`).
    pub perps_funded: bool,
    pub _reserved: [u8; 23],
    #[max_len(MAX_HOLDINGS)]
    pub holdings: Vec<Holding>,
    #[max_len(MAX_POSITIONS)]
    pub positions: Vec<PerpPosition>,
}

/// That a wallet has claimed its test SOL, at the `claim` + wallet seeds. Its existence is the limit: a second claim cannot create it again.
#[account]
#[derive(InitSpace)]
pub struct ClaimRecord {
    pub trader: Pubkey,
    /// When, in seconds since 1970.
    pub claimed_at: i64,
    pub lamports: u64,
    pub bump: u8,
}

/// Shares held in one side of one question. A winning share pays a dollar.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Debug, Default, PartialEq, Eq, InitSpace)]
pub struct Stake {
    /// The app's number for the question.
    pub market: u64,
    /// 0 yes, 1 no.
    pub side: u8,
    /// With 6 decimals.
    pub shares: u64,
    /// What they cost, in dollars with 6 decimals.
    pub cost: u64,
    /// When first bought, in seconds since 1970.
    pub opened_at: i64,
}

/// One wallet's predictions, at the `predict` + wallet seeds. The balance is a number in this account, not real money.
#[account]
#[derive(InitSpace)]
pub struct PredictAccount {
    pub trader: Pubkey,
    pub balance: u64,
    /// Orders made. A signed price names the number it is for, so it works once.
    pub trade_count: u64,
    pub reset_count: u32,
    pub bump: u8,
    pub _reserved: [u8; 32],
    #[max_len(MAX_STAKES)]
    pub stakes: Vec<Stake>,
}

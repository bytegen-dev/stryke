use anchor_lang::prelude::*;

use crate::constants::MAX_LOTS;

/// Program-wide settings: who may change them, and whose signature a price must carry. One account, at the `config` seed.
#[account]
#[derive(InitSpace)]
pub struct GlobalConfig {
    /// May change the price signer. Set once, to the program's upgrade authority, when the config is created.
    pub admin: Pubkey,
    /// The key whose ed25519 signature a trade's price must carry (the app's server holds the private half).
    pub price_signer: Pubkey,
    pub bump: u8,
    /// When the current claim window started (seconds since 1970), and how many claims it holds. The window is a day: a claim past the daily limit is refused until it
    /// ends, so a stolen approval key or a crowd of accounts can empty the vault only so fast. (These took the first 12 of the old 64 reserved bytes: the size is the same.)
    pub claims_window_start: i64,
    pub claims_in_window: u32,
    pub _reserved: [u8; 52],
}

/// One buy that is still (partly) open. A sell uses the oldest lots first (first in, first out), as Replay does for a real wallet.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, Default, PartialEq, Eq, InitSpace)]
pub struct Lot {
    pub mint: Pubkey,
    /// What is left of this lot, in the token's smallest unit.
    pub token_amount: u64,
    /// What the rest of this lot cost, in paper lamports.
    pub cost_lamports: u64,
    /// When it was bought, in seconds since 1970.
    pub opened_at: i64,
    /// The token's decimals, so an amount in the smallest unit can be shown as whole tokens. One value per token: a trade that says otherwise is refused.
    pub decimals: u8,
}

/// One person's paper trading account, at the `paper` + trader seeds (paper SOL) or the `paper-usd` + trader seeds (pUSD). The balance is a number in this account,
/// not real money. In a pUSD account the `_lamports` fields hold pUSD with nine decimals, and a lot's `mint` is the token's key on its own chain (see the app's
/// `src/lib/paper/book.ts`): the program never reads anything at that key.
#[account]
#[derive(InitSpace)]
pub struct PaperAccount {
    pub trader: Pubkey,
    /// Paper SOL (or pUSD) not in a position, with nine decimals.
    pub balance_lamports: u64,
    /// Trades made. A signed price names the number it is for, so it works once.
    pub trade_count: u64,
    pub reset_count: u32,
    pub bump: u8,
    pub _reserved: [u8; 32],
    /// Open lots, oldest first. The variable-size field is last.
    #[max_len(MAX_LOTS)]
    pub lots: Vec<Lot>,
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

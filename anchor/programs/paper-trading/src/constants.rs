use anchor_lang::prelude::*;

#[constant]
pub const GLOBAL_CONFIG_SEED: &[u8] = b"config";

#[constant]
pub const PAPER_ACCOUNT_SEED: &[u8] = b"paper";

/// What a new (or reset) paper account starts with: 100 paper SOL, in lamports. This is only a number kept in the account. No real SOL moves.
#[constant]
pub const STARTING_BALANCE_LAMPORTS: u64 = 100_000_000_000_u64;

/// The most open lots (one per buy) an account can hold. It keeps the account a fixed size, and keeps a sell's work (and compute) bounded.
#[constant]
pub const MAX_LOTS: u32 = 32;

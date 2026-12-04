use anchor_lang::prelude::*;

#[constant]
pub const GLOBAL_CONFIG_SEED: &[u8] = b"config";

#[constant]
pub const PAPER_ACCOUNT_SEED: &[u8] = b"paper";

/// The seed of a wallet's paper dollar (pUSD) account, beside its paper SOL one. Tokens on any chain the server prices in dollars (Ethereum, Base, BNB Chain, Arbitrum)
/// are traded from it.
#[constant]
pub const PAPER_USD_ACCOUNT_SEED: &[u8] = b"paper-usd";

/// What a new (or reset) pUSD account starts with: 10,000 pUSD, with nine decimals (the same scale as lamports). Only a number kept in the account.
#[constant]
pub const STARTING_BALANCE_USD: u64 = 10_000_000_000_000_u64;

/// What a new (or reset) paper account starts with: 100 paper SOL, in lamports. This is only a number kept in the account. No real SOL moves.
#[constant]
pub const STARTING_BALANCE_LAMPORTS: u64 = 100_000_000_000_u64;

/// The most open lots (one per buy) an account can hold. It keeps the account a fixed size, and keeps a sell's work (and compute) bounded.
#[constant]
pub const MAX_LOTS: u32 = 32;

/// How far ahead a signed price may expire, in seconds. A longer one is refused, so a price signed carelessly cannot be kept and used much later.
#[constant]
pub const MAX_QUOTE_TTL_SECS: i64 = 300;

/// The most decimals a token may have in a quote.
#[constant]
pub const MAX_DECIMALS: u8 = 18;

#[constant]
pub const VAULT_SEED: &[u8] = b"vault";

#[constant]
pub const CLAIM_SEED: &[u8] = b"claim";

/// What one wallet may claim from the vault, once: 0.05 test SOL. It covers opening the paper account (about 0.0143 of rent) and thousands of trades.
#[constant]
pub const CLAIM_LAMPORTS: u64 = 50_000_000_u64;

/// The most claims in one window, across everyone.
#[constant]
pub const DAILY_CLAIM_LIMIT: u32 = 50;

/// How long a window of claims is, in seconds: a day.
#[constant]
pub const CLAIM_WINDOW_SECS: i64 = 86_400;

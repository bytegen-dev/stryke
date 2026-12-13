use anchor_lang::prelude::*;

#[constant]
pub const GLOBAL_CONFIG_SEED: &[u8] = b"config";

/// The seed of a wallet's demo account: practice dollars for spot, and apart from them for perps.
#[constant]
pub const DEMO_ACCOUNT_SEED: &[u8] = b"demo";

/// Dollars are kept with 6 decimals (as USDC is): this is one dollar.
#[constant]
pub const USD: u64 = 1_000_000_u64;

/// What a new (or reset) demo account starts with, for spot and again for perps: $10,000 each. Only numbers kept in the account. No real money moves.
#[constant]
pub const STARTING_BALANCE: u64 = 10_000_000_000_u64;

/// Prices are dollars per whole token (or per whole coin of a perp) with 12 decimals, so a token at $0.00000001 still has four digits.
#[constant]
pub const PRICE_SCALE: u64 = 1_000_000_000_000_u64;

/// Perp sizes are coins with 8 decimals.
#[constant]
pub const SIZE_SCALE: u64 = 100_000_000_u64;

/// The most tokens held at once. Buying more of one held already adds to it, at the average cost.
#[constant]
pub const MAX_HOLDINGS: u32 = 20_u32;

/// The most perp positions open at once: one per market.
#[constant]
pub const MAX_POSITIONS: u32 = 12_u32;

/// The most take-profit levels on one position.
#[constant]
pub const MAX_TRIMS: u32 = 4_u32;

/// Hyperliquid's base taker fee, in millionths: 0.045%. Every demo order is a market order, so every one pays it.
#[constant]
pub const TAKER_FEE_PPM: u64 = 450_u64;

/// The most a signed quote may charge as a taker fee, in millionths: 1%. The price signer sets the venue's real fee, and this stops a mistake from charging more.
#[constant]
pub const MAX_FEE_PPM: u32 = 10_000_u32;

/// Hyperliquid refuses orders worth less than $10.
#[constant]
pub const MIN_NOTIONAL: u64 = 10_000_000_u64;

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

/// What one wallet may claim from the vault, once: 0.05 test SOL. It covers opening the demo account (about 0.024 of rent) and thousands of orders.
#[constant]
pub const CLAIM_LAMPORTS: u64 = 50_000_000_u64;

/// The most claims in one window, across everyone.
#[constant]
pub const DAILY_CLAIM_LIMIT: u32 = 50;

/// How long a window of claims is, in seconds: a day.
#[constant]
pub const CLAIM_WINDOW_SECS: i64 = 86_400;

/// The seed of a wallet's prediction account: practice dollars for yes and no questions, apart from spot and perps.
#[constant]
pub const PREDICT_ACCOUNT_SEED: &[u8] = b"predict";

/// The most question sides held at once.
#[constant]
pub const MAX_STAKES: u32 = 20_u32;

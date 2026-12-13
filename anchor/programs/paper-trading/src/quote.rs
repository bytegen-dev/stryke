//! The signed price a trade must carry. Devnet has no real markets, so the app's server reads a real price, signs it with the price signer's key, and puts the
//! signature in an ed25519 instruction right before the trade. The chain checks that signature itself (the ed25519 program fails the transaction if it is wrong);
//! this module checks that the signed message is for exactly this trade, by this trader, once, and still fresh.

use anchor_lang::prelude::*;
use solana_instructions_sysvar::{load_current_index_checked, load_instruction_at_checked};
use solana_sdk_ids::ed25519_program;

use crate::{constants::*, error::PaperError};

/// Which way a spot trade goes.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum Side {
    Buy = 0,
    Sell = 1,
}

/// What a perp price is signed for. Each is its own byte in the message, so a price for opening a long cannot close a position or settle one.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum PerpAction {
    OpenLong = 1,
    OpenShort = 2,
    Close = 3,
    Settle = 4,
}

/// The price a spot trade is made at, as the instruction is given it. The server signs these fields (with the trader, the side and the trade number).
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, PartialEq, Eq)]
pub struct Quote {
    /// The token's key (see `Holding::token`). Nothing on devnet is read at this address.
    pub token: Pubkey,
    /// The token's decimals, so a price per whole token applies to an amount in the smallest unit.
    pub decimals: u8,
    /// Dollars for one whole token, with 12 decimals.
    pub price: u64,
    /// When the price stops being usable, in seconds since 1970.
    pub expires_at: i64,
}

/// A perp market's prices from Hyperliquid at one moment, as the instruction is given them. The server signs these fields (with the trader, the action and a number).
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, PartialEq, Eq)]
pub struct PerpQuote {
    /// Hyperliquid's name for the market, in UTF-8, padded with zeros.
    pub market: [u8; 32],
    /// What a market order on this side fills at (the book's price), with 12 decimals. For a close or a settle, the closing side's.
    pub fill_px: u64,
    /// The mark price: liquidation, stops and take profits are measured against it.
    pub mark_px: u64,
    /// The oracle price: funding is counted on it.
    pub oracle_px: u64,
    /// The hourly funding rate, with 12 decimals: positive when longs pay.
    pub funding_hourly: i64,
    pub max_leverage: u8,
    pub sz_decimals: u8,
    /// The taker fee of the venue the price comes from (Hyperliquid, Jupiter, Phoenix), in millionths. The price signer signs it with the rest, so it is part of the audit trail.
    pub fee_ppm: u32,
    pub expires_at: i64,
}

const SPOT_DOMAIN: &[u8] = b"stryke-demo-spot-v1";
const PERP_DOMAIN: &[u8] = b"stryke-demo-perp-v1";
/// Domain tag, program, trader, token, side, decimals, price, trade number, expiry.
pub const SPOT_MESSAGE_LEN: usize = 19 + 32 + 32 + 32 + 1 + 1 + 8 + 8 + 8;
/// Domain tag, program, trader, market, action, fill, mark, oracle, funding, highest leverage, size decimals, fee, number, expiry.
pub const PERP_MESSAGE_LEN: usize = 19 + 32 + 32 + 32 + 1 + 8 + 8 + 8 + 8 + 1 + 1 + 4 + 8 + 8;

/// The exact bytes the price signer signs for a spot trade. The program builds them itself from the trade it is asked to make, so nothing the caller says can change what was signed.
pub fn spot_message(program_id: &Pubkey, trader: &Pubkey, side: Side, quote: &Quote, trade_number: u64) -> Vec<u8> {
    let mut m = Vec::with_capacity(SPOT_MESSAGE_LEN);
    m.extend_from_slice(SPOT_DOMAIN);
    m.extend_from_slice(program_id.as_ref());
    m.extend_from_slice(trader.as_ref());
    m.extend_from_slice(quote.token.as_ref());
    m.push(side as u8);
    m.push(quote.decimals);
    m.extend_from_slice(&quote.price.to_le_bytes());
    m.extend_from_slice(&trade_number.to_le_bytes());
    m.extend_from_slice(&quote.expires_at.to_le_bytes());
    m
}

/// The exact bytes the price signer signs for a perp action. `number` is the account's trade count for the person's own orders, and its keeper count for a settle.
pub fn perp_message(program_id: &Pubkey, trader: &Pubkey, action: PerpAction, quote: &PerpQuote, number: u64) -> Vec<u8> {
    let mut m = Vec::with_capacity(PERP_MESSAGE_LEN);
    m.extend_from_slice(PERP_DOMAIN);
    m.extend_from_slice(program_id.as_ref());
    m.extend_from_slice(trader.as_ref());
    m.extend_from_slice(&quote.market);
    m.push(action as u8);
    m.extend_from_slice(&quote.fill_px.to_le_bytes());
    m.extend_from_slice(&quote.mark_px.to_le_bytes());
    m.extend_from_slice(&quote.oracle_px.to_le_bytes());
    m.extend_from_slice(&quote.funding_hourly.to_le_bytes());
    m.push(quote.max_leverage);
    m.push(quote.sz_decimals);
    m.extend_from_slice(&quote.fee_ppm.to_le_bytes());
    m.extend_from_slice(&number.to_le_bytes());
    m.extend_from_slice(&quote.expires_at.to_le_bytes());
    m
}

fn u16_at(data: &[u8], at: usize) -> Result<u16> {
    let bytes = data.get(at..at + 2).ok_or(PaperError::QuoteMalformed)?;
    Ok(u16::from_le_bytes([bytes[0], bytes[1]]))
}

/// Checks that the instruction right before this one is the ed25519 program's, holding one signature by `signer` over exactly `expected`, with the signature, key and
/// message all inside that instruction. (The ed25519 program itself fails the transaction if the signature is wrong; this checks it says what this instruction needs.)
fn verify_signed(instructions: &AccountInfo, signer: &Pubkey, expected: &[u8]) -> Result<()> {
    let current = load_current_index_checked(instructions)? as usize;
    require!(current >= 1, PaperError::QuoteMissing);
    let ix = load_instruction_at_checked(current - 1, instructions).map_err(|_| error!(PaperError::QuoteMissing))?;
    require!(ix.program_id == ed25519_program::ID, PaperError::QuoteMissing);

    // The ed25519 program's data: a count and a padding byte, then per signature seven u16 fields saying where its signature, key and message are. They may point at
    // another instruction's data, which the check below would then not be looking at: so every one must say "this instruction" (u16::MAX).
    let d = &ix.data;
    require!(d.len() >= 16 && d[0] == 1, PaperError::QuoteMalformed);
    let (signature_at, signature_ix, key_at, key_ix, message_at, message_len, message_ix) =
        (u16_at(d, 2)?, u16_at(d, 4)?, u16_at(d, 6)?, u16_at(d, 8)?, u16_at(d, 10)? as usize, u16_at(d, 12)? as usize, u16_at(d, 14)?);
    require!(signature_ix == u16::MAX && key_ix == u16::MAX && message_ix == u16::MAX, PaperError::QuoteMalformed);
    let _ = signature_at;

    let key = d.get(key_at as usize..key_at as usize + 32).ok_or(PaperError::QuoteMalformed)?;
    require!(key == signer.as_ref(), PaperError::QuoteWrongSigner);

    let signed = d.get(message_at..message_at.saturating_add(message_len)).ok_or(PaperError::QuoteMalformed)?;
    require!(signed == expected, PaperError::QuoteMismatch);
    Ok(())
}

fn fresh(expires_at: i64, now: i64) -> Result<()> {
    require!(now <= expires_at, PaperError::QuoteExpired);
    require!(expires_at <= now.saturating_add(MAX_QUOTE_TTL_SECS), PaperError::QuoteTooLong);
    Ok(())
}

/// Checks the ed25519 instruction right before this one holds the price signer's signature over exactly this spot trade, and the price is fresh.
pub fn verify_spot(instructions: &AccountInfo, program_id: &Pubkey, signer: &Pubkey, trader: &Pubkey, side: Side, quote: &Quote, trade_number: u64, now: i64) -> Result<()> {
    require!(quote.price > 0 && quote.decimals <= MAX_DECIMALS, PaperError::InvalidQuote);
    fresh(quote.expires_at, now)?;
    verify_signed(instructions, signer, &spot_message(program_id, trader, side, quote, trade_number))
}

/// Checks the ed25519 instruction right before this one holds the price signer's signature over exactly this perp action, and the prices are fresh and make sense.
pub fn verify_perp(instructions: &AccountInfo, program_id: &Pubkey, signer: &Pubkey, trader: &Pubkey, action: PerpAction, quote: &PerpQuote, number: u64, now: i64) -> Result<()> {
    require!(quote.fill_px > 0 && quote.mark_px > 0 && quote.oracle_px > 0 && quote.max_leverage >= 1 && quote.sz_decimals <= 8 && quote.fee_ppm <= MAX_FEE_PPM, PaperError::InvalidQuote);
    fresh(quote.expires_at, now)?;
    verify_signed(instructions, signer, &perp_message(program_id, trader, action, quote, number))
}

/// The price of one side of one question, as the instruction is given it.
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, PartialEq, Eq)]
pub struct PredictQuote {
    /// The app's number for the question.
    pub market: u64,
    /// 0 yes, 1 no.
    pub side: u8,
    /// Dollars for one share, with 6 decimals: more than nothing and less than a dollar.
    pub price: u64,
    pub expires_at: i64,
}

const PREDICT_DOMAIN: &[u8] = b"stryke-demo-predict-v1";
const RESULT_DOMAIN: &[u8] = b"stryke-demo-result-v1";
/// Domain tag, program, trader, question, side, buy or sell, price, trade number, expiry.
pub const PREDICT_MESSAGE_LEN: usize = 22 + 32 + 32 + 8 + 1 + 1 + 8 + 8 + 8;
/// Domain tag, program, trader, question, outcome, expiry.
pub const RESULT_MESSAGE_LEN: usize = 21 + 32 + 32 + 8 + 1 + 8;

/// The exact bytes the price signer signs for buying (`action` 0) or selling (1) a side of a question.
pub fn predict_message(program_id: &Pubkey, trader: &Pubkey, action: u8, quote: &PredictQuote, trade_number: u64) -> Vec<u8> {
    let mut m = Vec::with_capacity(PREDICT_MESSAGE_LEN);
    m.extend_from_slice(PREDICT_DOMAIN);
    m.extend_from_slice(program_id.as_ref());
    m.extend_from_slice(trader.as_ref());
    m.extend_from_slice(&quote.market.to_le_bytes());
    m.push(quote.side);
    m.push(action);
    m.extend_from_slice(&quote.price.to_le_bytes());
    m.extend_from_slice(&trade_number.to_le_bytes());
    m.extend_from_slice(&quote.expires_at.to_le_bytes());
    m
}

/// The exact bytes the price signer signs to say how a question came out for one wallet's holdings.
pub fn result_message(program_id: &Pubkey, trader: &Pubkey, market: u64, outcome: u8, expires_at: i64) -> Vec<u8> {
    let mut m = Vec::with_capacity(RESULT_MESSAGE_LEN);
    m.extend_from_slice(RESULT_DOMAIN);
    m.extend_from_slice(program_id.as_ref());
    m.extend_from_slice(trader.as_ref());
    m.extend_from_slice(&market.to_le_bytes());
    m.push(outcome);
    m.extend_from_slice(&expires_at.to_le_bytes());
    m
}

#[allow(clippy::too_many_arguments)]
pub fn verify_predict(instructions: &AccountInfo, program_id: &Pubkey, signer: &Pubkey, trader: &Pubkey, action: u8, quote: &PredictQuote, number: u64, now: i64) -> Result<()> {
    require!(quote.side <= 1 && quote.price > 0 && quote.price < USD, PaperError::InvalidQuote);
    fresh(quote.expires_at, now)?;
    verify_signed(instructions, signer, &predict_message(program_id, trader, action, quote, number))
}

#[allow(clippy::too_many_arguments)]
pub fn verify_result(instructions: &AccountInfo, program_id: &Pubkey, signer: &Pubkey, trader: &Pubkey, market: u64, outcome: u8, expires_at: i64, now: i64) -> Result<()> {
    fresh(expires_at, now)?;
    verify_signed(instructions, signer, &result_message(program_id, trader, market, outcome, expires_at))
}

const CLAIM_DOMAIN: &[u8] = b"replay-paper-claim-v1";
/// Domain tag, program, wallet, expiry.
pub const CLAIM_MESSAGE_LEN: usize = 21 + 32 + 32 + 8;

/// The exact bytes the server signs to approve one wallet's claim of test SOL. A different tag and length from a trade's price, so one can never stand in for the other.
pub fn claim_message(program_id: &Pubkey, trader: &Pubkey, expires_at: i64) -> Vec<u8> {
    let mut m = Vec::with_capacity(CLAIM_MESSAGE_LEN);
    m.extend_from_slice(CLAIM_DOMAIN);
    m.extend_from_slice(program_id.as_ref());
    m.extend_from_slice(trader.as_ref());
    m.extend_from_slice(&expires_at.to_le_bytes());
    m
}

/// Checks the signed approval right before this instruction names this wallet, comes from `signer`, and is fresh.
pub fn verify_claim(instructions: &AccountInfo, program_id: &Pubkey, signer: &Pubkey, trader: &Pubkey, expires_at: i64, now: i64) -> Result<()> {
    fresh(expires_at, now)?;
    verify_signed(instructions, signer, &claim_message(program_id, trader, expires_at))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn hex(m: &[u8]) -> String {
        m.iter().map(|b| format!("{b:02x}")).collect()
    }

    /// The app's server builds these bytes in TypeScript (src/lib/paper/message.ts, tested against the same hex), so the two must never drift apart.
    #[test]
    fn the_spot_message_is_laid_out_as_the_server_builds_it() {
        let quote = Quote { token: Pubkey::new_from_array([2; 32]), decimals: 6, price: 123_456_789_000, expires_at: 1_700_000_000 };
        let m = spot_message(&crate::id(), &Pubkey::new_from_array([1; 32]), Side::Buy, &quote, 7);
        assert_eq!(m.len(), SPOT_MESSAGE_LEN);
        assert_eq!(hex(&m), SPOT_EXPECTED_HEX);
    }

    #[test]
    fn the_perp_message_is_laid_out_as_the_server_builds_it() {
        let mut market = [0u8; 32];
        market[..3].copy_from_slice(b"BTC");
        let quote = PerpQuote { market, fill_px: 100_000_000_000_000_000, mark_px: 99_990_000_000_000_000, oracle_px: 99_980_000_000_000_000, funding_hourly: -12_500_000, max_leverage: 40, sz_decimals: 5, fee_ppm: 450, expires_at: 1_700_000_000 };
        let m = perp_message(&crate::id(), &Pubkey::new_from_array([1; 32]), PerpAction::OpenLong, &quote, 7);
        assert_eq!(m.len(), PERP_MESSAGE_LEN);
        assert_eq!(hex(&m), PERP_EXPECTED_HEX);
    }

    /// The server builds these bytes in TypeScript too (src/lib/paper/message.ts), tested against the same hex.
    #[test]
    fn the_claim_message_is_laid_out_as_the_server_builds_it() {
        let m = claim_message(&crate::id(), &Pubkey::new_from_array([1; 32]), 1_700_000_000);
        assert_eq!(m.len(), CLAIM_MESSAGE_LEN);
        assert_eq!(hex(&m), CLAIM_EXPECTED_HEX);
    }

    #[test]
    fn the_prediction_messages_are_laid_out_as_the_server_builds_them() {
        let trader = Pubkey::new_from_array([1; 32]);
        let quote = PredictQuote { market: 1_000_561_261, side: 1, price: 420_000, expires_at: 1_700_000_000 };
        let m = predict_message(&crate::id(), &trader, 1, &quote, 7);
        assert_eq!(m.len(), PREDICT_MESSAGE_LEN);
        assert_eq!(hex(&m), "737472796b652d64656d6f2d707265646963742d7631a8128a2532934bc9b47456932b77ff373c1020d60c59d195f75f63cb0829188901010101010101010101010101010101010101010101010101010101010101016d5aa33b000000000101a068060000000000070000000000000000f1536500000000");
        let r = result_message(&crate::id(), &trader, 1_000_561_261, 2, 1_700_000_000);
        assert_eq!(r.len(), RESULT_MESSAGE_LEN);
        assert_eq!(hex(&r), "737472796b652d64656d6f2d726573756c742d7631a8128a2532934bc9b47456932b77ff373c1020d60c59d195f75f63cb0829188901010101010101010101010101010101010101010101010101010101010101016d5aa33b000000000200f1536500000000");
    }

    pub const SPOT_EXPECTED_HEX: &str = "737472796b652d64656d6f2d73706f742d7631a8128a2532934bc9b47456932b77ff373c1020d60c59d195f75f63cb08291889010101010101010101010101010101010101010101010101010101010101010102020202020202020202020202020202020202020202020202020202020202020006081a99be1c000000070000000000000000f1536500000000";
    pub const PERP_EXPECTED_HEX: &str = "737472796b652d64656d6f2d706572702d7631a8128a2532934bc9b47456932b77ff373c1020d60c59d195f75f63cb08291889010101010101010101010101010101010101010101010101010101010101010142544300000000000000000000000000000000000000000000000000000000000100008a5d784563010060170f603c630100c0a4c047336301e04341ffffffffff2805c2010000070000000000000000f1536500000000";
    pub const CLAIM_EXPECTED_HEX: &str = "7265706c61792d70617065722d636c61696d2d7631a8128a2532934bc9b47456932b77ff373c1020d60c59d195f75f63cb08291889010101010101010101010101010101010101010101010101010101010101010100f1536500000000";
}

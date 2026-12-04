//! The signed price a trade must carry. Devnet has no real markets, so the app's server reads a real price, signs it with the price signer's key, and puts the
//! signature in an ed25519 instruction right before the trade. The chain checks that signature itself (the ed25519 program fails the transaction if it is wrong);
//! this module checks that the signed message is for exactly this trade, by this trader, once, and still fresh.

use anchor_lang::prelude::*;
use solana_instructions_sysvar::{load_current_index_checked, load_instruction_at_checked};
use solana_sdk_ids::ed25519_program;

use crate::{constants::*, error::PaperError};

/// What a quote is for.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
#[repr(u8)]
pub enum Side {
    Buy = 0,
    Sell = 1,
}

/// Which paper account a price is for. Each signs under its own tag, so a price in paper SOL can never be used in the pUSD account, or the other way round.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Book {
    Sol,
    Usd,
}

impl Book {
    fn domain(self) -> &'static [u8] {
        match self {
            Book::Sol => DOMAIN,
            Book::Usd => USD_DOMAIN,
        }
    }
}

/// The price a trade is made at, as the instruction is given it. The server signs these fields (with the trader, the side and the trade number).
#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, Debug, PartialEq, Eq)]
pub struct Quote {
    /// The token's mint on mainnet, which is where its price comes from. Nothing on devnet is read at this address.
    pub mint: Pubkey,
    /// The token's decimals, so a price per whole token applies to an amount in the smallest unit.
    pub decimals: u8,
    /// Paper lamports (or pUSD with nine decimals) for one whole token.
    pub price_lamports: u64,
    /// When the price stops being usable, in seconds since 1970.
    pub expires_at: i64,
}

const DOMAIN: &[u8] = b"replay-paper-quote-v1";
/// The pUSD account's tag: the same length as the paper SOL one, so the two messages are laid out the same.
const USD_DOMAIN: &[u8] = b"replay-paper-usd-q-v1";
/// Domain tag, program, trader, mint, side, decimals, price, trade number, expiry.
pub const MESSAGE_LEN: usize = 21 + 32 + 32 + 32 + 1 + 1 + 8 + 8 + 8;

/// The exact bytes the price signer signs. The program builds them itself from the trade it is asked to make, so nothing the caller says can change what was signed.
pub fn message(program_id: &Pubkey, trader: &Pubkey, side: Side, quote: &Quote, trade_number: u64) -> Vec<u8> {
    message_for(Book::Sol, program_id, trader, side, quote, trade_number)
}

/// The bytes signed for a trade in one paper account: its tag, then the same fields.
pub fn message_for(book: Book, program_id: &Pubkey, trader: &Pubkey, side: Side, quote: &Quote, trade_number: u64) -> Vec<u8> {
    let mut m = Vec::with_capacity(MESSAGE_LEN);
    m.extend_from_slice(book.domain());
    m.extend_from_slice(program_id.as_ref());
    m.extend_from_slice(trader.as_ref());
    m.extend_from_slice(quote.mint.as_ref());
    m.push(side as u8);
    m.push(quote.decimals);
    m.extend_from_slice(&quote.price_lamports.to_le_bytes());
    m.extend_from_slice(&trade_number.to_le_bytes());
    m.extend_from_slice(&quote.expires_at.to_le_bytes());
    m
}

fn u16_at(data: &[u8], at: usize) -> Result<u16> {
    let bytes = data.get(at..at + 2).ok_or(PaperError::QuoteMalformed)?;
    Ok(u16::from_le_bytes([bytes[0], bytes[1]]))
}

/// What a trade is, for checking a price against: who is trading, on which side, which trade this is for them, and the time.
pub struct Trade<'a> {
    pub book: Book,
    pub program_id: &'a Pubkey,
    pub price_signer: &'a Pubkey,
    pub trader: &'a Pubkey,
    pub side: Side,
    pub trade_number: u64,
    pub now: i64,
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

/// Checks the ed25519 instruction right before this one: it holds one signature, by `price_signer`, over exactly the message for this trade; and the quote has not
/// expired and does not run too long.
pub fn verify(instructions: &AccountInfo, trade: &Trade, quote: &Quote) -> Result<()> {
    let Trade { book, program_id, price_signer, trader, side, trade_number, now } = *trade;
    require!(quote.price_lamports > 0 && quote.decimals <= MAX_DECIMALS, PaperError::InvalidQuote);
    require!(now <= quote.expires_at, PaperError::QuoteExpired);
    require!(quote.expires_at <= now.saturating_add(MAX_QUOTE_TTL_SECS), PaperError::QuoteTooLong);
    verify_signed(instructions, price_signer, &message_for(book, program_id, trader, side, quote, trade_number))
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
    require!(now <= expires_at, PaperError::QuoteExpired);
    require!(expires_at <= now.saturating_add(MAX_QUOTE_TTL_SECS), PaperError::QuoteTooLong);
    verify_signed(instructions, signer, &claim_message(program_id, trader, expires_at))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The app's server builds these bytes in TypeScript (src/lib/paper/message.ts, tested against the same hex), so the two must never drift apart.
    #[test]
    fn the_signed_message_is_laid_out_as_the_server_builds_it() {
        let quote = Quote { mint: Pubkey::new_from_array([2; 32]), decimals: 6, price_lamports: 123_456_789, expires_at: 1_700_000_000 };
        let m = message(&crate::id(), &Pubkey::new_from_array([1; 32]), Side::Buy, &quote, 7);
        assert_eq!(m.len(), MESSAGE_LEN);
        let hex: String = m.iter().map(|b| format!("{b:02x}")).collect();
        assert_eq!(hex, EXPECTED_HEX);
    }

    /// The server builds these bytes in TypeScript too (src/lib/paper/message.ts), tested against the same hex.
    #[test]
    fn the_claim_message_is_laid_out_as_the_server_builds_it() {
        let m = claim_message(&crate::id(), &Pubkey::new_from_array([1; 32]), 1_700_000_000);
        assert_eq!(m.len(), CLAIM_MESSAGE_LEN);
        let hex: String = m.iter().map(|b| format!("{b:02x}")).collect();
        assert_eq!(hex, CLAIM_EXPECTED_HEX);
    }

    /// The pUSD tag is the only difference from a paper SOL price: the same length, and every field after it the same.
    #[test]
    fn a_pusd_price_differs_from_a_sol_one_only_in_its_tag() {
        let quote = Quote { mint: Pubkey::new_from_array([2; 32]), decimals: 6, price_lamports: 123_456_789, expires_at: 1_700_000_000 };
        let trader = Pubkey::new_from_array([1; 32]);
        let sol = message_for(Book::Sol, &crate::id(), &trader, Side::Buy, &quote, 7);
        let usd = message_for(Book::Usd, &crate::id(), &trader, Side::Buy, &quote, 7);
        assert_eq!(usd.len(), MESSAGE_LEN);
        assert_eq!(&usd[..21], b"replay-paper-usd-q-v1");
        assert_ne!(sol[..21], usd[..21]);
        assert_eq!(sol[21..], usd[21..]);
        let hex: String = usd.iter().map(|b| format!("{b:02x}")).collect();
        assert_eq!(hex, USD_EXPECTED_HEX);
    }

    pub const USD_EXPECTED_HEX: &str = "7265706c61792d70617065722d7573642d712d7631a8128a2532934bc9b47456932b77ff373c1020d60c59d195f75f63cb0829188901010101010101010101010101010101010101010101010101010101010101010202020202020202020202020202020202020202020202020202020202020202000615cd5b0700000000070000000000000000f1536500000000";

    pub const CLAIM_EXPECTED_HEX: &str = "7265706c61792d70617065722d636c61696d2d7631a8128a2532934bc9b47456932b77ff373c1020d60c59d195f75f63cb08291889010101010101010101010101010101010101010101010101010101010101010100f1536500000000";

    pub const EXPECTED_HEX: &str = "7265706c61792d70617065722d71756f74652d7631a8128a2532934bc9b47456932b77ff373c1020d60c59d195f75f63cb0829188901010101010101010101010101010101010101010101010101010101010101010202020202020202020202020202020202020202020202020202020202020202000615cd5b0700000000070000000000000000f1536500000000";
}

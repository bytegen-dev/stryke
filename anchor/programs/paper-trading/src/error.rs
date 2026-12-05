use anchor_lang::prelude::*;

#[error_code]
pub enum PaperError {
    #[msg("Only the program's upgrade authority can set up the config")]
    NotUpgradeAuthority,
    #[msg("Only the config's admin can do this")]
    NotAdmin,
    #[msg("The price signer cannot be the empty address")]
    InvalidPriceSigner,
    #[msg("The transaction has no signed price right before this instruction")]
    QuoteMissing,
    #[msg("The signed price is not in the expected form")]
    QuoteMalformed,
    #[msg("The price was not signed by the price signer")]
    QuoteWrongSigner,
    #[msg("The signed price is not for this trade")]
    QuoteMismatch,
    #[msg("The signed price has expired")]
    QuoteExpired,
    #[msg("The signed price expires too far ahead")]
    QuoteTooLong,
    #[msg("The price must be more than zero, and the token's decimals no more than 18")]
    InvalidQuote,
    #[msg("The amount is too small to trade")]
    InvalidAmount,
    #[msg("Not enough balance for this")]
    InsufficientBalance,
    #[msg("Not enough of this token to sell")]
    InsufficientTokens,
    #[msg("The account holds the most tokens it can: sell one first")]
    TooManyHoldings,
    #[msg("The numbers are too large")]
    MathOverflow,
    #[msg("This token is already held with a different number of decimals")]
    DecimalsMismatch,
    #[msg("The vault does not hold enough test SOL for that")]
    VaultTooLow,
    #[msg("All of today's test SOL has been given out. Try again tomorrow")]
    ClaimLimitReached,
    #[msg("Test SOL cannot be sent to the vault itself")]
    InvalidRecipient,
    #[msg("The account holds the most positions it can: close one first")]
    TooManyPositions,
    #[msg("That leverage isn't allowed on this market")]
    InvalidLeverage,
    #[msg("The position would be worth less than the minimum")]
    BelowMinimum,
    #[msg("No position is open on that market")]
    PositionNotFound,
    #[msg("A position on the other side is open on that market: close it first")]
    OppositeSide,
    #[msg("The position is open at another leverage: add to it at that leverage")]
    LeverageMismatch,
    #[msg("The stop has to be on the losing side of the entry, and before liquidation")]
    InvalidStop,
    #[msg("Each take profit has to be on the winning side of the entry, and together they cannot be more than the position")]
    InvalidTrims,
    #[msg("Choose how much to close, more than 0% and at most 100%")]
    InvalidFraction,
}

use anchor_lang::prelude::*;

#[error_code]
pub enum PaperError {
    #[msg("Only the program's upgrade authority can set up the config")]
    NotUpgradeAuthority,
    #[msg("Only the config's admin can do this")]
    NotAdmin,
    #[msg("The price signer cannot be the empty address")]
    InvalidPriceSigner,
}

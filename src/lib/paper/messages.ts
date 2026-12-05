/** What a person is told when a paper transaction did not go through, in their words. */
export function paperError(e: unknown, fallback = "That couldn't be completed. Nothing was sent unless your wallet says so."): string {
  const m = e instanceof Error ? e.message : "";
  if (/blockhash not found/i.test(m)) return "The test network didn't take it in time. Try again.";
  if (/6007|expired/i.test(m)) return "The price expired while your wallet was open. Try again.";
  if (/6006/.test(m)) return "Your account changed since the price was read. Reload and try again.";
  if (/reject|declin|denied|cancel|closed/i.test(m)) return "You declined it in your wallet, so nothing was sent.";
  if (/devnet|testnet|chain|network|cluster|unsupported/i.test(m)) return "Your wallet couldn't use the test network. Turn on its testnet mode, then try again.";
  if (/insufficient|0x1\b|debit an account|fee|lamports/i.test(m)) return "Your wallet needs a little test SOL for network fees. You can get some at faucet.solana.com.";
  return m && m.length < 160 ? m : fallback;
}

/**
 * Test SOL a wallet needs, in SOL. Opening the account pays its rent (about 0.0143 for its 1,921 bytes, kept in the account), and every trade pays about 0.00001 in network
 * fees (two signatures: the wallet's and the price's). The limits leave some room above those.
 */
export const MIN_SOL_TO_OPEN = 0.02;
export const MIN_SOL_TO_TRADE = 0.001;

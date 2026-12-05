/** What a person is told when a demo transaction did not go through, in their words. */
export function paperError(e: unknown, fallback = "That couldn't be completed. Nothing was sent unless your wallet says so."): string {
  const m = e instanceof Error ? e.message : "";
  if (/blockhash not found/i.test(m)) return "The test network didn't take it in time. Try again.";
  if (/6007|expired/i.test(m)) return "The price expired while your wallet was open. Try again.";
  if (/6006/.test(m)) return "Your account changed since the price was read. Reload and try again.";
  const codes: Record<string, string> = {
    "6011": "There isn't enough in your demo balance for that.",
    "6012": "You don't hold that much of this token.",
    "6013": "You hold the most tokens a demo account can. Sell one first.",
    "6019": "You have the most positions a demo account can. Close one first.",
    "6020": "That leverage isn't allowed on this market.",
    "6021": "That's below the $10 minimum for a position.",
    "6022": "That position is already closed.",
    "6023": "You have a position on the other side of this market. Close it first.",
    "6024": "You have a position here at another leverage. Add to it at that leverage.",
    "6025": "The stop has to be on the losing side of your entry, before liquidation.",
    "6026": "Each take profit has to be on the winning side of your entry, and together no more than the position.",
    "6027": "Choose how much to close, more than 0% and at most 100%.",
  };
  const code = /\b(60[12]\d)\b/.exec(m)?.[1] ?? (/custom program error: 0x(17[0-9a-f]{2})/i.exec(m) ? String(parseInt(/0x(17[0-9a-f]{2})/i.exec(m)![1], 16)) : null);
  if (code && codes[code]) return codes[code];
  if (/reject|declin|denied|cancel|closed/i.test(m)) return "You declined it in your wallet, so nothing was sent.";
  if (/devnet|testnet|chain|network|cluster|unsupported/i.test(m)) return "Your wallet couldn't use the test network. Turn on its testnet mode, then try again.";
  if (/insufficient|0x1\b|debit an account|fee|lamports/i.test(m)) return "Your wallet needs a little test SOL for network fees. You can get some at faucet.solana.com.";
  return m && m.length < 160 ? m : fallback;
}

/**
 * Test SOL a wallet needs, in SOL. Opening the account pays its rent (about 0.024 for its 3.3 KB, kept in the account), and every trade pays about 0.00001 in network
 * fees (two signatures: the wallet's and the price's). The limits leave some room above those.
 */
export const MIN_SOL_TO_OPEN = 0.03;
export const MIN_SOL_TO_TRADE = 0.001;

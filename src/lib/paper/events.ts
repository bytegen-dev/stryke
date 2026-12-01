/** Sent (with a PaperProposal) when someone chooses to review a paper trade a CoTrader suggested: the paper trading host opens the trade dialog for it. */
export const PAPER_TRADE_EVENT = "replay:paper-trade";

/** Sent when a paper trade or a new paper account has been made somewhere other than the paper trading screen, so that screen looks again. */
export const PAPER_CHANGED_EVENT = "replay:paper-changed";

/** Sent (with a PaperTradeDone, and the id of the CoTrader that suggested it) once a paper trade that a CoTrader suggested has been made, so the chat can say so. */
export const PAPER_TRADE_DONE_EVENT = "replay:paper-trade-done";

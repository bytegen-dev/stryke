/** Sent (with the suggestion, the id of the CoTrader that made it and `result`: "placed" or "declined") when a review of a suggested trade ends, so its card in the chat shows how it ended. */
export const PROPOSAL_RESULT_EVENT = "replay:proposal-result";

/** Sent (with a PaperProposal) when someone chooses to review a paper trade a CoTrader suggested: the paper trading host opens the trade dialog for it. */
export const PAPER_TRADE_EVENT = "replay:paper-trade";

/** Sent when a paper trade or a new paper account has been made somewhere other than the paper trading screen, so that screen looks again. */
export const PAPER_CHANGED_EVENT = "replay:paper-changed";

/** Sent (with a PaperTradeDone, and the id of the CoTrader that suggested it) once a paper trade that a CoTrader suggested has been made, so the chat can say so. */
export const PAPER_TRADE_DONE_EVENT = "replay:paper-trade-done";

/** Sent (with a PerpProposal and the id of the CoTrader that suggested it) when someone chooses to review a paper perps order a CoTrader suggested: the perps host opens the order dialog for it. */
export const PERP_TRADE_EVENT = "replay:perp-trade";

/** Sent (with a PredictProposal and the id of the CoTrader that suggested it) when someone chooses to review a prediction market trade a CoTrader suggested: the predict host opens the trade box. */
export const PREDICT_TRADE_EVENT = "replay:predict-trade";

/** Sent (with a CopyProposal and the id of the CoTrader that suggested it) when someone chooses to review a change to copy trading a CoTrader suggested: the copy change host opens its dialog. */
/** Open the review of a copy waiting for an answer: detail is `{ id }` (a copy event). */
export const COPY_REVIEW_EVENT = "replay:copy-review";
export const COPY_CHANGE_EVENT = "replay:copy-change";

/** Sent (with a StrikeProposal and the id of the CoTrader that suggested it) when someone chooses to review a Strike order a CoTrader suggested: the Strike host opens its confirm dialog. */
export const STRIKE_TRADE_EVENT = "replay:strike-trade";

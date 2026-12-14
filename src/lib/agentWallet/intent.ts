/**
 * Whether the person really asked for a trade, read only from what THEY wrote. A CoTrader also reads token names, news and other traders' data, any of which can carry
 * words meant for it, so for real money the model's say-so is not enough: the coin and the amount have to be in the person's own recent messages.
 */

/** Words that ask for a trade, in the languages the app speaks. */
const BUY = /\b(buy|buys|purchase|ape|grab|swap|compra|comprar|cómprame|achète|acheter|achetez|kauf|kaufe|kaufen)\b|买|買|购|購|사줘|사 |매수|구매/i;
const SELL = /\b(sell|dump|swap|close|vende|vender|véndelo|vends|vendre|vendez|verkauf|verkaufe|verkaufen)\b|卖|賣|売|팔아|팔 |매도|판매/i;

/** A message that says not to, or only asks about it. */
const declines = (text: string) => /\b(don'?t|do not|never|not|should i|what if|no compres|ne pas|nicht)\b|不要|别|別|하지 ?마|しないで/i.test(text);
const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const mentions = (text: string, word: string) => word.length > 0 && new RegExp(`(^|[^\\p{Script=Latin}\\p{N}])\\$?${escape(word)}(?![\\p{Script=Latin}\\p{N}])`, "iu").test(text);
const numbers = (text: string) => (text.match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => Number(/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(n) ? n.replace(/,/g, "") : n.replace(",", ".")));

export interface Asked {
  side: "buy" | "sell";
  /** The coin's address, ticker and name: any one of them in the person's words names it. */
  mint: string;
  symbol: string;
  name?: string;
  usd?: number;
  percent?: number;
}

/** `said` is the person's own messages, oldest first. Null when they asked for it; else what is missing, for the CoTrader to ask them for. */
export function notAsked(said: string[], trade: Asked): string | null {
  const recent = said.slice(-3);
  const latest = recent.at(-1) ?? "";
  // A token chooses its own name, so for a buy only the ticker (or the address) counts.
  const names = [trade.symbol, trade.side === "sell" ? (trade.name ?? "") : ""].filter((w) => w.trim().length > 1);
  const coin = (text: string) => text.includes(trade.mint) || names.some((w) => mentions(text, w));
  const amount = (text: string) => (trade.side === "buy" ? numbers(text).includes(trade.usd ?? -1) : (trade.percent ?? 100) === 100 || numbers(text).includes(trade.percent!) || (trade.percent === 50 && /\b(half|mitad|moitié|hälfte)\b|一半|半分|절반/i.test(text)));
  const verb = trade.side === "buy" ? BUY : SELL;
  const how = trade.side === "buy" ? `"buy $${trade.usd} of ${trade.symbol}"` : `"sell ${trade.percent ?? 100}% of ${trade.symbol}"`;
  // The latest message either asks for the trade itself, or is a short answer to a question about it ("BONK", "$5").
  const answering = verb.test(latest) || latest.trim().split(/\s+/).length <= 4;
  const ok = !declines(latest) && answering && recent.some((t) => verb.test(t)) && recent.some(coin) && recent.some(amount) && (coin(latest) || (trade.side === "buy" && amount(latest)));
  return ok ? null : `Not done: the person's own words don't say this clearly enough. Ask them to write it in one line, like ${how}.`;
}

const OPEN_WORDS: Record<"long" | "short", RegExp> = { long: /\blong\b|做多|開多|开多|ロング|롱/i, short: /\bshort\b|做空|開空|开空|ショート|숏/i };
const CLOSE_WORDS = /\b(close|exit|cierra|cerrar|ferme|fermer|schließ\w*)\b|平仓|平倉|決済|청산/i;

/** The same for a perps order: the person's latest message has to say the direction (or "close"), the coin, and for an open the dollars and the leverage. */
export function perpNotAsked(said: string[], order: { action: "open" | "close"; market: string; side: "long" | "short"; usd?: number; leverage?: number }): string | null {
  const latest = said.at(-1) ?? "";
  const names: Record<string, string> = { SOL: "solana", BTC: "bitcoin", ETH: "ethereum" };
  const coin = mentions(latest, order.market) || mentions(latest, names[order.market] ?? "");
  const got = numbers(latest.replace(/(\d)\s*x\b/gi, "$1 "));
  const ok = !declines(latest) && (order.action === "close" ? CLOSE_WORDS.test(latest) && coin : OPEN_WORDS[order.side].test(latest) && coin && got.includes(order.usd ?? -1) && got.includes(order.leverage ?? -1));
  if (ok) return null;
  const how = order.action === "close" ? `"close my ${order.market} ${order.side}"` : `"${order.side} ${order.market} with $${order.usd} at ${order.leverage}x"`;
  return `Not done: the person's own latest message doesn't say this clearly enough. Ask them to write it in one line, like ${how}.`;
}

const SIDE_WORDS: Record<"yes" | "no", RegExp> = { yes: /\byes\b|\bsí\b|\bsi\b|\boui\b|\bja\b|はい|是|예/i, no: /\bno\b|\bnon\b|\bnein\b|いいえ|否|아니/i };
const PREDICT_CLOSE = /\b(close|sell|claim|cierra|cerrar|vende|vendre|ferme|verkauf\w*|schließ\w*)\b|平仓|卖出|领取|決済|売|청산|매도/i;

/** How many of a market's question's own words the person's message uses, out of how many there are. */
const namesMarket = (said: string, title: string, need: number) => {
  const words = [...new Set(title.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w.length >= 3 && !/^(the|will|and|for|win|yes|who|what|this|that)$/.test(w)))];
  return words.filter((w) => mentions(said, w)).length >= Math.max(1, Math.min(need, words.length));
};

/** For a prediction trade the person's latest message has to name the market; a buy also its YES or NO and its dollars, and selling or claiming has to say so. */
export function predictNotAsked(said: string[], order: { action: "buy" | "close" | "claim"; title: string; side?: "yes" | "no"; usd?: number }): string | null {
  const latest = said.at(-1) ?? "";
  const ok = !declines(latest) && namesMarket(latest, order.title, order.action === "buy" ? 2 : 1) && (order.action === "buy" ? SIDE_WORDS[order.side ?? "yes"].test(latest) && numbers(latest).includes(order.usd ?? -1) : PREDICT_CLOSE.test(latest));
  if (ok) return null;
  const how = order.action === "buy" ? `"buy ${order.side?.toUpperCase()} for $${order.usd}" and the market's name` : `"${order.action} my position" and the market's name`;
  return `Not done: the person's own latest message doesn't say this clearly enough. Ask them to write it in one line: ${how}.`;
}

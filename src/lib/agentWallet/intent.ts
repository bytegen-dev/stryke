/**
 * Whether the person really asked for a trade, read only from what THEY wrote. A CoTrader also reads token names, news and other traders' data, any of which can carry
 * words meant for it, so for real money the model's say-so is not enough: the coin and the amount have to be in the person's own recent messages.
 */

/** Words that ask for a trade, in the languages the app speaks. */
const BUY = /\b(buy|buys|purchase|ape|grab|swap|compra|comprar|cómprame|achète|acheter|achetez|kauf|kaufe|kaufen)\b|买|買|购|購|사줘|사 |매수|구매/i;
const SELL = /\b(sell|dump|swap|close|vende|vender|véndelo|vends|vendre|vendez|verkauf|verkaufe|verkaufen)\b|卖|賣|売|팔아|팔 |매도|판매/i;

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
  const names = [trade.symbol, trade.name ?? ""].filter((w) => w.trim().length > 1);
  const coin = (text: string) => text.includes(trade.mint) || names.some((w) => mentions(text, w));
  const amount = (text: string) => (trade.side === "buy" ? numbers(text).includes(trade.usd ?? -1) : (trade.percent ?? 100) === 100 || numbers(text).includes(trade.percent!) || (trade.percent === 50 && /\b(half|mitad|moitié|hälfte)\b|一半|半分|절반/i.test(text)));
  const verb = trade.side === "buy" ? BUY : SELL;
  const how = trade.side === "buy" ? `"buy $${trade.usd} of ${trade.symbol}"` : `"sell ${trade.percent ?? 100}% of ${trade.symbol}"`;
  // The latest message either asks for the trade itself, or is a short answer to a question about it ("BONK", "$5").
  const answering = verb.test(latest) || latest.trim().split(/\s+/).length <= 4;
  const ok = answering && recent.some((t) => verb.test(t)) && recent.some(coin) && recent.some(amount) && (coin(latest) || (trade.side === "buy" && amount(latest)));
  return ok ? null : `Not done: the person's own words don't say this clearly enough. Ask them to write it in one line, like ${how}.`;
}

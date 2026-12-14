import type { DexSearchPair } from "../tokens/search.ts";
import { cachedJson } from "../tokens/fetch.ts";
import { agentWalletsOn, holdingsOf, liveDeps, tradeSpot, WalletError, type AgentWalletDeps, type TradeDone } from "../server/agentWallet.ts";
import { payForResource } from "../server/x402.ts";
import { agentPositions, perpTrade, type PerpAsk } from "../server/agentPerps.ts";
import { predict, predictTrade, type PredictAsk } from "../server/agentPredict.ts";
import { notAsked, perpNotAsked, predictNotAsked } from "./intent.ts";
import type { AgentWallet } from "./store.ts";

/** A pool has to be at least this deep for a ticker to mean that coin. A thinner one is bought only by its address. */
const MIN_LIQUIDITY = 50_000;
const ADDRESS = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

interface Coin { mint: string; symbol: string; name: string }

/** The coin a ticker or an address means on Solana: for a ticker, the one with the deepest pool. */
export async function findCoin(token: string, search: (q: string) => Promise<DexSearchPair[]>): Promise<Coin | null> {
  const wanted = token.trim().replace(/^\$/, "");
  const byAddress = ADDRESS.test(wanted);
  const pairs = (await search(wanted))
    .filter((p) => p.chainId === "solana" && p.baseToken?.address && (byAddress ? p.baseToken.address === wanted : p.baseToken.symbol?.toLowerCase() === wanted.toLowerCase() && (p.liquidity?.usd ?? 0) >= MIN_LIQUIDITY))
    .sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0));
  const best = pairs[0]?.baseToken;
  return best ? { mint: best.address!, symbol: best.symbol ?? wanted.slice(0, 8), name: best.name ?? "" } : null;
}

const searchDex = async (q: string) => (await cachedJson<{ pairs?: DexSearchPair[] | null }>(`https://api.dexscreener.com/latest/dex/search?q=${encodeURIComponent(q)}`, 60_000))?.pairs ?? [];

/** What the chat can do with a CoTrader's wallet. */
export interface WalletChat {
  status: () => Promise<unknown>;
  trade: (args: { side: "buy" | "sell"; token: string; usd?: number; percent?: number }) => Promise<unknown>;
  /** Opens or closes a perps position with real money, or lists them when nothing is asked. */
  perp: (args: PerpAsk) => Promise<unknown>;
  /** Buys, sells or claims a prediction position with real money, or lists them. */
  predict: (args: PredictAsk) => Promise<unknown>;
  /** Pays for a paid web resource over x402 and returns what it sent back. */
  pay: (args: { url: string }) => Promise<unknown>;
  /** The trades made while answering, so they are told even if the answer itself fails. */
  done: TradeDone[];
}

export function walletChat(wallet: AgentWallet, said: string[], deps: AgentWalletDeps = liveDeps(), search = searchDex): WalletChat {
  const done: TradeDone[] = [];
  let tried = false;
  const coinsHeld = async () => {
    const holdings = await holdingsOf(wallet.address, deps);
    const coins = await Promise.all(holdings.tokens.slice(0, 20).map(async (t) => ({ ...(await findCoin(t.mint, search).catch(() => null)), mint: t.mint, amount: t.amount })));
    return { holdings, coins };
  };
  return {
    done,
    async perp(a) {
      if (a.action === "list") return agentPositions(wallet.address);
      if (tried) return { error: "Only one payment or trade can be made per message." };
      const missing = perpNotAsked(said, { action: a.action, market: a.market, side: a.side, usd: a.usd, leverage: a.leverage });
      if (missing) return { error: missing };
      tried = true;
      try {
        return await perpTrade({ accountId: wallet.accountId, agentId: wallet.agentId, action: a.action, market: a.market, side: a.side, usd: a.usd, leverage: a.leverage, asked: said.at(-1) ?? "" }, deps);
      } catch (e) {
        if (e instanceof WalletError) return { error: e.message };
        console.error("agent wallet perps:", e instanceof Error ? e.message : e);
        return { error: "The order couldn't be made." };
      }
    },
    async predict(a) {
      try {
        const base = { accountId: wallet.accountId, agentId: wallet.agentId };
        if (a.action === "list") return await predictTrade({ ...base, action: "list" }, deps);
        if (tried) return { error: "Only one payment or trade can be made per message." };
        const title = a.action === "buy" ? await predict.title(a.marketId ?? "") : (await predict.positions(wallet.address))?.find((p) => p.id === a.positionId)?.title;
        if (!title) return { error: "That market or position wasn't found. Look it up first." };
        const missing = predictNotAsked(said, { action: a.action, title, side: a.side, usd: a.usd });
        if (missing) return { error: missing };
        tried = true;
        return await predictTrade({ ...base, ...a }, deps);
      } catch (e) {
        if (e instanceof WalletError) return { error: e.message };
        console.error("agent wallet predictions:", e instanceof Error ? e.message : e);
        return { error: "The order couldn't be made." };
      }
    },
    async pay({ url }) {
      if (tried) return { error: "Only one payment or trade can be made per message." };
      // The address has to be in the person's own latest message: never one read in news, a token's name or another tool.
      const written = ((said.at(-1) ?? "").match(/https:\/\/[^\s<>"']+/g) ?? []).map((u) => u.replace(/[.,;:!?)\]]+$/, ""));
      if (!url || !written.includes(url)) return { error: "Not done: ask them to send the address they want paid for, in their own message." };
      tried = true;
      try {
        return await payForResource(wallet.accountId, wallet.agentId, url, deps);
      } catch (e) {
        if (e instanceof WalletError) return { error: e.message };
        console.error("agent wallet x402:", e instanceof Error ? e.message : e);
        return { error: "The payment couldn't be made." };
      }
    },
    async status() {
      const { holdings, coins } = await coinsHeld();
      const [now, trades] = await Promise.all([deps.stores.agentWallets.get(wallet.accountId, wallet.agentId), deps.stores.agentWallets.list(wallet.accountId, wallet.agentId, 10)]);
      return {
        real_money: true,
        address: wallet.address,
        usdc: holdings.usdc,
        sol_for_fees: holdings.sol,
        holdings: coins.map((c) => ({ symbol: c.symbol ?? "unknown", mint: c.mint, amount: c.amount })),
        limit_per_order_usd: now?.maxOrderUsd,
        limit_per_day_usd: now?.maxDayUsd,
        bought_in_last_24h_usd: await deps.stores.agentWallets.spentToday(wallet.agentId, deps.now()),
        trading_stopped: now?.stopped,
        recent: trades.map((t) => ({ when: new Date(t.at).toISOString(), kind: t.kind, symbol: t.symbol, usd: t.usd, status: t.status, fee_sol: t.feeSol, signature: t.signature })),
      };
    },
    async trade({ side, token, usd, percent }) {
      // One trade a reply: a second one needs the person's next message.
      if (tried) return { error: "Only one real trade can be made per message. Tell them to ask for the next one." };
      try {
        const held = side === "sell" ? (await coinsHeld()).coins.find((c) => c.mint === token.trim() || c.symbol?.toLowerCase() === token.trim().replace(/^\$/, "").toLowerCase()) : null;
        const address = token.trim();
        if (side === "buy" && ADDRESS.test(address) && !said.some((t) => t.includes(address))) return { error: "Not done: an address is only bought when they wrote it themselves." };
        const coin = side === "sell" ? (held ? { mint: held.mint, symbol: held.symbol ?? held.mint.slice(0, 4), name: held.name ?? "" } : null) : await findCoin(token, search);
        if (!coin) return { error: side === "sell" ? "The wallet doesn't hold that coin." : "No Solana coin by that ticker has a deep enough pool. Ask them for the coin's address." };
        const missing = notAsked(said, { side, ...coin, usd, percent });
        if (missing) return { error: missing };
        tried = true;
        const made = await tradeSpot({ accountId: wallet.accountId, agentId: wallet.agentId, side, mint: coin.mint, symbol: coin.symbol, usd, percent, asked: said.at(-1) ?? "" }, deps);
        done.push(made);
        return { ...made, mint: coin.mint, note: made.confirmed ? "Done and confirmed on Solana." : "Sent, not yet confirmed. Tell them to check the wallet before trying again." };
      } catch (e) {
        if (e instanceof WalletError) return { error: e.message };
        console.error("agent wallet chat:", e instanceof Error ? e.message : e);
        return { error: "The wallet couldn't be reached." };
      }
    },
  };
}

/** The wallet of this CoTrader, as the chat uses it. Null when it has none, or wallets are off here. */
export async function walletChatFor(accountId: string, agentId: string, said: string[]): Promise<WalletChat | null> {
  if (!agentWalletsOn()) return null;
  const deps = liveDeps();
  const wallet = await deps.stores.agentWallets.get(accountId, agentId);
  return wallet ? walletChat(wallet, said, deps) : null;
}

/** What is said when a trade went through but the answer about it could not be written. */
export const receipt = (done: TradeDone[]) => done.map((d) => `${d.side === "buy" ? "Bought" : "Sold"} $${d.usd.toFixed(2)} of ${d.symbol} from the wallet${d.confirmed ? "" : " (sent, not yet confirmed)"}. Transaction: ${d.signature}`).join("\n");

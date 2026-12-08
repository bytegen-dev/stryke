"use client";

import { address } from "@solana/kit";
import { createSolanaRpc } from "@solana/kit";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePredictPositions } from "@/components/predict/usePredictPositions";
import { useSigningWallet } from "@/components/SigningWalletProvider";
import { PAPER_RPC } from "@/lib/paper/program.ts";
import { poolAt, SAMPLE_MARKETS, type PredictMarket } from "@/lib/predict/markets.ts";
import { quoteSell } from "@/lib/predict/pmamm.ts";

const TOKEN_PROGRAM = "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA";
const EVERY_MS = 15_000;

/** One thing held in a market: tokens of one side, what they cost, and what they would fetch if sold now. */
export interface Holding {
  marketId: string;
  side: "yes" | "no";
  shares: number;
  cost: number;
  worth: number;
}

interface Read {
  markets: PredictMarket[];
  pusd: string | null;
  preparing: boolean;
}

/**
 * Everything the Predict screens need: the markets (the app's own on the chain when they can be read, practice ones when not), the wallet's pUSD and what it holds in each
 * market, read from the chain and read again every few seconds and after each trade. `holdings` counts what the chain says for a chain market and what this browser kept for a
 * practice one. The cost of a holding is what this browser recorded for it, or its worth now when it has no record.
 */
export function usePredict(now: number) {
  const { paperSigner } = useSigningWallet();
  const owner = paperSigner?.address ?? null;
  const local = usePredictPositions();
  const [read, setRead] = useState<Read | null>(null);
  const [tokens, setTokens] = useState<{ owner: string; balances: Record<string, number> } | null>(null);
  const seq = useRef(0);

  const loadMarkets = useCallback(async () => {
    try {
      const r = await fetch("/api/predict/markets", { cache: "no-store" });
      if (!r.ok) throw new Error("no markets");
      const j = (await r.json()) as Read;
      setRead({ markets: j.markets ?? [], pusd: j.pusd ?? null, preparing: Boolean(j.preparing) });
    } catch {
      setRead((was) => was ?? { markets: [], pusd: null, preparing: false });
    }
  }, []);

  const loadTokens = useCallback(async () => {
    if (!owner) return;
    const mine = ++seq.current;
    try {
      const rpc = createSolanaRpc(PAPER_RPC);
      const { value } = await rpc.getTokenAccountsByOwner(address(owner), { programId: address(TOKEN_PROGRAM) }, { encoding: "jsonParsed", commitment: "confirmed" }).send();
      if (mine !== seq.current) return;
      const balances: Record<string, number> = {};
      for (const row of value) {
        const info = (row.account.data as unknown as { parsed?: { info?: { mint?: string; tokenAmount?: { uiAmount?: number | null } } } }).parsed?.info;
        if (info?.mint) balances[info.mint] = (balances[info.mint] ?? 0) + (info.tokenAmount?.uiAmount ?? 0);
      }
      setTokens({ owner, balances });
    } catch {
      // the balances show as they were; the next read tries again
    }
  }, [owner]);

  useEffect(() => {
    const tick = () => {
      if (document.visibilityState === "hidden") return;
      void loadMarkets();
      void loadTokens();
    };
    tick();
    const id = window.setInterval(tick, EVERY_MS);
    document.addEventListener("visibilitychange", tick);
    return () => {
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [loadMarkets, loadTokens]);

  const onchain = Boolean(read && read.markets.length > 0);
  const markets = read ? (read.markets.length > 0 ? read.markets : SAMPLE_MARKETS) : SAMPLE_MARKETS;
  const balances = tokens && tokens.owner === owner ? tokens.balances : null;
  const pusd = read?.pusd && balances ? (balances[read.pusd] ?? 0) : null;

  const holdings = useMemo<Holding[]>(() => {
    const rows: Holding[] = [];
    for (const m of markets) {
      for (const side of ["yes", "no"] as const) {
        const record = local.positions.find((p) => p.marketId === m.id && p.side === side);
        const shares = m.chain ? (balances?.[side === "yes" ? m.chain.yesMint : m.chain.noMint] ?? 0) : (record?.shares ?? 0);
        if (shares < 0.005) continue;
        const worth = quoteSell(poolAt(m, now), side, shares).proceeds;
        const cost = record && record.shares > 0 ? record.cost * Math.min(1, shares / record.shares) : worth;
        rows.push({ marketId: m.id, side, shares, cost, worth });
      }
    }
    return rows;
  }, [markets, balances, local.positions, now]);

  const reload = useCallback(async () => {
    await new Promise((r) => setTimeout(r, 1_500));
    await Promise.all([loadMarkets(), loadTokens()]);
  }, [loadMarkets, loadTokens]);

  return { ready: read !== null && local.ready, markets, onchain, preparing: read?.preparing ?? false, pusdMint: read?.pusd ?? null, pusd, balances, holdings, owner, signer: paperSigner, reload, record: local };
}

import type { ComponentType, SVGProps } from "react";
import {
  NetworkSolana,
  NetworkEthereum,
  NetworkBase,
  NetworkBinanceSmartChain,
  NetworkArbitrumOne,
  NetworkRobinhood,
} from "@web3icons/react";
import { ElysiumMark } from "./ElysiumMark.tsx";
import type { ChainId } from "@/lib/chain/chains.ts";
import { cn } from "@/lib/utils";

type Icon = ComponentType<SVGProps<SVGSVGElement> & { size?: string | number; variant?: "mono" | "branded" | "background" }>;

/**
 * A small mark for each chain, using the official network icons from web3icons so every chain is instantly recognizable. Branded variant keeps each chain's own colours.
 */
const ICONS: Record<ChainId, Icon> = {
  solana: NetworkSolana,
  ethereum: NetworkEthereum,
  base: NetworkBase,
  bnb: NetworkBinanceSmartChain,
  arbitrum: NetworkArbitrumOne,
  robinhood: NetworkRobinhood,
  elysium: ElysiumMark,
};

export function ChainIcon({ chain, className }: { chain: ChainId; className?: string }) {
  const Icon = ICONS[chain];
  return <Icon variant="branded" className={cn("shrink-0", className)} />;
}

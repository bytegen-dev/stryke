"use client";

import { Network } from "lucide-react";
import { useTranslations } from "next-intl";
import { Section } from "@/components/kit/kit";
import type { ChainId } from "@/lib/chain/chains.ts";
import { bubbleMapUrl } from "@/lib/links.ts";

/** InsightX's map of a token's holders and the links between them, embedded and the transfers between them, embedded. Nothing on a chain it does not draw. It loads when it nears the screen. */
export function BubbleMap({ address, chain }: { address: string; chain: ChainId }) {
  const tk = useTranslations("token");
  const src = bubbleMapUrl(chain, address);
  if (!src) return null;
  return (
    <Section title={tk("bubbleMap")} icon={Network}>
      <iframe src={src} title={tk("bubbleMapTitle")} loading="lazy" allow="clipboard-write" className="block h-[28rem] w-full border-0 sm:h-[34rem]" />
    </Section>
  );
}

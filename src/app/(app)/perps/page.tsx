import type { Metadata } from "next";
import { PerpsScreen } from "@/components/perps/PerpsScreen";

export const metadata: Metadata = { title: "Perps", description: "Trade perps on Hyperliquid with your own wallet." };

export default function PerpsPage() {
  return <PerpsScreen />;
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { PaperScreen } from "@/components/paper/PaperScreen";
import { PaperSkeleton } from "@/components/skeletons";

export const metadata: Metadata = { title: "Paper trading", description: "Practice spot and perps trading with paper money at real prices." };

export default function PaperPage() {
  return (
    <Suspense fallback={<PaperSkeleton />}>
      <PaperScreen />
    </Suspense>
  );
}

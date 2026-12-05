import type { Metadata } from "next";
import { Suspense } from "react";
import { PaperScreen } from "@/components/paper/PaperScreen";
import { PaperSkeleton } from "@/components/skeletons";

export const metadata: Metadata = { title: "Demo", description: "Practice spot and perps trading with $10,000 of demo dollars at real prices." };

export default function PaperPage() {
  return (
    <Suspense fallback={<PaperSkeleton />}>
      <PaperScreen />
    </Suspense>
  );
}

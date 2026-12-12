import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { ResearchScreen } from "@/components/research/ResearchScreen";
import { ResearchSkeleton } from "@/components/skeletons";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav"))("research"), description: (await getTranslations("pages"))("researchIntro") };
}

export default function ResearchPage() {
  return (
    <Suspense fallback={<ResearchSkeleton />}>
      <ResearchScreen />
    </Suspense>
  );
}

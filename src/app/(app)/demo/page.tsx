import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { Suspense } from "react";
import { PaperScreen } from "@/components/paper/PaperScreen";
import { PaperSkeleton } from "@/components/skeletons";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav"))("demo"), description: (await getTranslations("pages"))("demoIntro").replace("\n", " ") };
}

export default function PaperPage() {
  return (
    <Suspense fallback={<PaperSkeleton />}>
      <PaperScreen />
    </Suspense>
  );
}

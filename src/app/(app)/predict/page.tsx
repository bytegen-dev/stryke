import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PredictScreen } from "@/components/predict/PredictScreen";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav"))("predict"), description: (await getTranslations("pages"))("predictIntro") };
}

export default function PredictPage() {
  return <PredictScreen />;
}

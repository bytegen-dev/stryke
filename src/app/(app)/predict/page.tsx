import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { LiveScreen } from "@/components/predict/LiveScreen";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav"))("predict"), description: (await getTranslations("pages"))("predictLiveIntro") };
}

export default function PredictPage() {
  return <LiveScreen />;
}

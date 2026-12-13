import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { MoversScreen } from "@/components/movers/MoversScreen";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav"))("movers"), description: (await getTranslations("pages"))("moversIntro") };
}

export default function MoversPage() {
  return <MoversScreen />;
}

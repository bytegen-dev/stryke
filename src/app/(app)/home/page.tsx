import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SummonHome } from "@/components/home/SummonHome";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav"))("home"), description: (await getTranslations("summon")).raw("intro").replace(/<\/?\w>/g, "") };
}

export default function HomePage() {
  return <SummonHome />;
}

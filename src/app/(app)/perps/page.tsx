import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { DemoPerps, InDemo } from "@/components/demo/DemoScreens";
import { PerpsScreen } from "@/components/perps/PerpsScreen";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav"))("perps"), description: (await getTranslations("pages"))("perpsIntro").replace("\n", " ") };
}

export default function PerpsPage() {
  return (
    <InDemo demo={<DemoPerps />}>
      <PerpsScreen />
    </InDemo>
  );
}

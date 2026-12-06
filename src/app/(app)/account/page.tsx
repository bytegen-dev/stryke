import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AccountPanel } from "@/components/AccountPanel";
import { PageHeader } from "@/components/shell/PageHeader";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("nav"))("account") };
}

export default async function AccountPage() {
  const nav = await getTranslations("nav");
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title={nav("account")} />
      <AccountPanel />
    </div>
  );
}

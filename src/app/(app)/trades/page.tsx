import { redirect } from "next/navigation";

/** Trades is a tab of Wallets now. Old links, with whatever they carry, land on it. */
export default async function TradesPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const query = new URLSearchParams({ tab: "trades" });
  for (const [key, value] of Object.entries(await searchParams)) if (key !== "tab" && typeof value === "string") query.set(key, value);
  redirect(`/wallets?${query}`);
}

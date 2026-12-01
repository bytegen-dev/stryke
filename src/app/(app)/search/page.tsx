import type { Metadata } from "next";
import { OpenSearch } from "@/components/OpenSearch";

export const metadata: Metadata = { title: "Search" };

/** /search opens the search window (see OpenSearch). With ?q=bonk it starts with that typed in. */
export default async function SearchPage({ searchParams }: { searchParams: Promise<{ q?: string | string[] }> }) {
  const { q } = await searchParams;
  return <OpenSearch q={(Array.isArray(q) ? q[0] : q) ?? ""} />;
}

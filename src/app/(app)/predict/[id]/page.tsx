import { redirect } from "next/navigation";

/** Practice trading moved to the Demo screen: an old address for a market goes to its page there. */
export default async function OldMarketPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/demo/predict/${encodeURIComponent(id)}`);
}

export const dynamic = "force-dynamic";

/** The id of the build being served, so an open page can tell when it is out of date. */
export function GET() {
  return Response.json({ id: process.env.NEXT_PUBLIC_BUILD_ID ?? null }, { headers: { "Cache-Control": "no-store" } });
}

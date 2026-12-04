import { isRegionSlug } from "@/lib/geo/regions";
import { isRegionLaunched } from "@/lib/regions/launched";
import { nearPayload } from "@/lib/search/near";

export const dynamic = "force-dynamic";

/**
 * `GET /api/busca/perto?region=sul` — the region's municipalities with their centroid and radius, for the search sheet's "Perto de você". Static data, the
 * same for everybody (nothing about the visitor goes in or comes out of this request: the closest place is worked out on the device), so it is kept for a day.
 * The browser asks for it only after the visitor has allowed the location.
 */
export async function GET(request: Request) {
  const region = new URL(request.url).searchParams.get("region") ?? "";
  if (!isRegionSlug(region) || !isRegionLaunched(region)) return Response.json({ error: "unknown region" }, { status: 404 });
  return Response.json(nearPayload(region), { headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800" } });
}

import { isRegionSlug } from "@/lib/geo/regions";
import { isRegionLaunched } from "@/lib/regions/launched";
import { searchSuggestions } from "@/lib/search/suggestions";

// Read once the sheet opens (never prerendered); the answer is the same for everybody, so it may be shared and kept for a few minutes.
export const dynamic = "force-dynamic";

/**
 * `GET /api/busca/sugestoes?region=sul` — what the search sheet shows before anything is typed (src/lib/search/suggestions.ts): the best-selling
 * arts, the collections and the states. Public data only (titles, links, images, the lowest price); never a sales count.
 */
export async function GET(request: Request) {
  const region = new URL(request.url).searchParams.get("region") ?? "";
  if (!isRegionSlug(region) || !isRegionLaunched(region)) return Response.json({ error: "unknown region" }, { status: 404 });
  return Response.json(searchSuggestions(region), { headers: { "Cache-Control": "public, max-age=60, s-maxage=300, stale-while-revalidate=900" } });
}

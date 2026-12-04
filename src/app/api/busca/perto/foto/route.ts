import { isRegionSlug } from "@/lib/geo/regions";
import { isRegionLaunched } from "@/lib/regions/launched";
import { nearCityPhoto } from "@/lib/search/near";

export const dynamic = "force-dynamic";

/**
 * `GET /api/busca/perto/foto?region=sul&uf=SC&slug=florianopolis` — the photo of that city's shirt, for the search sheet's "Perto de você" card. Public data
 * (a product photo), the same for everybody; the visitor's coordinate is never part of it (the closest city is worked out on the device, and only the city
 * is asked for here).
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const region = params.get("region") ?? "";
  const uf = params.get("uf") ?? "";
  const slug = params.get("slug") ?? "";
  if (!isRegionSlug(region) || !isRegionLaunched(region) || !/^[A-Za-z]{2}$/.test(uf) || !/^[a-z0-9][a-z0-9-]{0,80}$/.test(slug)) return Response.json({ error: "unknown city" }, { status: 404 });
  return Response.json({ image: nearCityPhoto(region, uf, slug) }, { headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800" } });
}

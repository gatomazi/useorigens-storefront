import centroids from "../../../../../data/geo/centroides.json";
import { catalogReadiness } from "@/lib/catalog/readiness";
import { getCatalog } from "@/lib/catalog/repository";
import type { CentroidRow } from "@/lib/geo/centroids";
import { localitiesOfRegion } from "@/lib/geo/localities";
import { isRegionSlug } from "@/lib/geo/regions";
import { mapaAtivo } from "@/lib/mapa/flag";
import { lugaresSemPonto, pontosDoMapa, type MapaPontos } from "@/lib/mapa/pontos";
import { isRegionLaunched } from "@/lib/regions/launched";
import { SHOWCASE } from "@/lib/site";

export const dynamic = "force-static";
export const revalidate = 3600;

// Not prebuilt, same reason as /api/cidades/<region>: the catalog snapshot lives on the runtime Volume and does not exist at `next build`
// time on Railway, so a prebuilt answer would bake an empty list. Generated on the first request, then ISR-cached.
export function generateStaticParams() {
  return [];
}

/**
 * `GET /api/mapa/<region>` — the cities of the interactive map (/mapa): where each place with a purchasable design is and how many
 * designs it has (src/lib/mapa/pontos.ts). Public data only, derived from the same catalog the city pages read. Off (404) unless the
 * map is on (MAPA_CIDADES). While the catalog is missing or partial (`/api` is outside the proxy's bootstrap gate), a 503 that nobody
 * caches, never an empty list that a CDN would keep.
 */
export async function GET(_request: Request, { params }: { params: Promise<{ region: string }> }) {
  const { region } = await params;
  if (!mapaAtivo() || !isRegionSlug(region) || !isRegionLaunched(region)) return new Response(null, { status: 404 });
  if (!catalogReadiness([region]).ready) {
    return new Response(null, { status: 503, headers: { "Cache-Control": "no-store", "Retry-After": "60" } });
  }
  const catalog = getCatalog();
  const covered = catalog.coveredLocalityIds(region);
  const featured = new Map<string, number>();
  for (const [uf, slug] of [SHOWCASE[region].hero, ...SHOWCASE[region].wall]) {
    const key = `${uf.toUpperCase()}:${slug}`;
    if (!featured.has(key)) featured.set(key, featured.size + 1);
  }
  const places = localitiesOfRegion(region).filter((place) => covered.has(place.id));
  const centroidTable = centroids.municipios as unknown as Record<string, CentroidRow>;
  const designCount = (id: string) => catalog.cityFamilies(id).length;
  const body: MapaPontos = {
    v: 1,
    region,
    cities: pontosDoMapa(places, centroidTable, designCount, featured),
    // The Federal District's administrative regions and the like: no dot, but the search finds them.
    sp: lugaresSemPonto(places, centroidTable, designCount),
  };
  return Response.json(body, { headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800" } });
}

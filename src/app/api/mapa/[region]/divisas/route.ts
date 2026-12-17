import divisasCentroOeste from "../../../../../../data/geo/mapa-divisas-centro-oeste.json";
import divisasNorte from "../../../../../../data/geo/mapa-divisas-norte.json";
import divisasSul from "../../../../../../data/geo/mapa-divisas-sul.json";
import { mapaAtivo } from "@/lib/mapa/flag";
import { isRegionSlug } from "@/lib/geo/regions";
import { isRegionLaunched } from "@/lib/regions/launched";

// Not prerendered: the flag is read at request time (a prerender at build would bake the answer of a build that never had MAPA_CIDADES set).
export const dynamic = "force-dynamic";

/** One file per region, built by scripts/build-mapa-divisas.mts; a region without a file has no borders to draw yet. */
const DIVISAS: Readonly<Record<string, unknown>> = { sul: divisasSul, norte: divisasNorte, "centro-oeste": divisasCentroOeste };

/**
 * `GET /api/mapa/<region>/divisas` — the borders between the municipalities of the region (GeoJSON MultiLineString, one Feature per state;
 * from the public IBGE municipal mesh, never fetched at runtime). Static data, cached for a day in the browser and a week at the CDN. The map
 * asks for it only once it is on screen, so it is not part of the first paint. Off (404) unless the map is on (MAPA_CIDADES).
 */
export async function GET(_request: Request, ctx: { params: Promise<{ region: string }> }) {
  const { region } = await ctx.params;
  const data = DIVISAS[region];
  if (!mapaAtivo() || !isRegionSlug(region) || !isRegionLaunched(region) || data === undefined) return new Response(null, { status: 404 });
  return Response.json(data, { headers: { "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800" } });
}

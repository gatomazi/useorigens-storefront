import ufs from "../../../../../data/geo/mapa-ufs.json";
import { mapaAtivo } from "@/lib/mapa/flag";

// Not prerendered: the flag is read at request time (a prerender at build would bake the answer of a build that never had MAPA_CIDADES set).
// The work is a JSON the bundle already holds; the CDN and the browser cache it through the headers below.
export const dynamic = "force-dynamic";

/**
 * `GET /api/mapa/estados` — the 27 state outlines of the interactive map (GeoJSON; built by scripts/build-mapa-ufs.mts from the public
 * IBGE state mesh, never fetched at runtime). Static data: cached for a day in the browser and a week at the CDN. Off (404) unless the
 * map is on (MAPA_CIDADES).
 */
export function GET() {
  if (!mapaAtivo()) return new Response(null, { status: 404 });
  return Response.json(ufs, { headers: { "Cache-Control": "public, max-age=86400, s-maxage=604800, stale-while-revalidate=604800" } });
}

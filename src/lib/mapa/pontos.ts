import type { CentroidRow } from "../geo/centroids";
import type { RegionSlug } from "../geo/regions";

/**
 * The cities of the interactive map (/mapa): every place of a region that has at least one purchasable design, with where it is and
 * how many designs ("modelos") it has. PURE (no I/O, no `server-only`) so the join is unit-tested and any renderer can reuse the data.
 *
 * A place is placed by its municipality centroid (data/geo/centroides.json, keyed by the 7-digit IBGE id, the same id the catalog uses).
 * A place without a centroid (a Federal District administrative region, the one municipality IBGE publishes no mesh for) is left out of
 * the map instead of being put somewhere it is not; it stays reachable through the "Sua cidade" journey.
 */
export type MapaPonto = {
  /** Name. */
  n: string;
  /** UF. */
  u: string;
  /** Slug of the place's page: /<region>/<uf>/<slug>. */
  s: string;
  /** Latitude, degrees. */
  la: number;
  /** Longitude, degrees. */
  lo: number;
  /** Designs (families) the place has. */
  m: number;
  /** Position (1-based) in the region's curated showcase (src/lib/site.ts SHOWCASE), when the place is in it: the shortcuts a state's panel offers. */
  d?: number;
};
export type MapaPontos = { v: 1; region: RegionSlug; cities: MapaPonto[] };

export type MapaLugar = { id: string; name: string; uf: string; slug: string };

export function pontosDoMapa(
  places: Iterable<MapaLugar>,
  centroids: Readonly<Record<string, CentroidRow>>,
  designCount: (placeId: string) => number,
  /** "<UF>:<slug>" (upper-case UF) → position in the curated showcase. */
  featured: ReadonlyMap<string, number> = new Map(),
): MapaPonto[] {
  const points: MapaPonto[] = [];
  for (const place of places) {
    const row = centroids[place.id];
    const m = designCount(place.id);
    if (!row || m <= 0) continue;
    const d = featured.get(`${place.uf}:${place.slug}`);
    points.push({ n: place.name, u: place.uf, s: place.slug, la: row[0], lo: row[1], m, ...(d !== undefined ? { d } : {}) });
  }
  // Deterministic: the response is cached by a CDN and diffed by tests.
  return points.sort((a, b) => a.u.localeCompare(b.u) || a.n.localeCompare(b.n, "pt-BR") || a.s.localeCompare(b.s));
}

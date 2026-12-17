import type { CentroidRow } from "../geo/centroids";
import type { RegionSlug } from "../geo/regions";

/**
 * The cities of the interactive map (/mapa): every place of a region that has at least one purchasable design, with where it is and
 * how many designs ("modelos") it has. PURE (no I/O, no `server-only`) so the join is unit-tested and any renderer can reuse the data.
 *
 * A place is placed by its municipality centroid (data/geo/centroides.json, keyed by the 7-digit IBGE id, the same id the catalog uses).
 * A place without a centroid (a Federal District administrative region, the one municipality IBGE publishes no mesh for) is left out of
 * the map instead of being put somewhere it is not. It is still a place with designs, so it is listed apart (`MapaSemPonto`): the search finds it,
 * and picking it frames its state and opens its panel, with no dot.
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
/** A place with designs and no centroid: found by the search only (it has no dot to tap). Same fields as a point, without the position. */
export type MapaSemPonto = Pick<MapaPonto, "n" | "u" | "s" | "m">;
/** `sp` is optional: an answer cached before it existed has none. */
export type MapaPontos = { v: 1; region: RegionSlug; cities: MapaPonto[]; sp?: MapaSemPonto[] };

export type MapaLugar = { id: string; name: string; uf: string; slug: string };

/** Deterministic: the response is cached by a CDN and diffed by tests. */
const porEstadoENome = (a: Pick<MapaPonto, "n" | "u" | "s">, b: Pick<MapaPonto, "n" | "u" | "s">) =>
  a.u.localeCompare(b.u) || a.n.localeCompare(b.n, "pt-BR") || a.s.localeCompare(b.s);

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
  return points.sort(porEstadoENome);
}

/** The places with designs that `pontosDoMapa` leaves out for lack of a centroid. Never guesses a position for them. */
export function lugaresSemPonto(places: Iterable<MapaLugar>, centroids: Readonly<Record<string, CentroidRow>>, designCount: (placeId: string) => number): MapaSemPonto[] {
  const semPonto: MapaSemPonto[] = [];
  for (const place of places) {
    const m = designCount(place.id);
    if (centroids[place.id] || m <= 0) continue;
    semPonto.push({ n: place.name, u: place.uf, s: place.slug, m });
  }
  return semPonto.sort(porEstadoENome);
}

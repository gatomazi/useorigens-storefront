import { nearestMunicipalities, type CentroidTable } from "../geo/centroids";

/**
 * "Perto de você": the table the browser downloads (only AFTER the visitor allows the location) and the pure step that turns a coordinate into the
 * closest places of the region. Client-safe on purpose (no `server-only`): the coordinate is only ever handed to `nearbyPlaces`, ON THE DEVICE; the site
 * never receives it, never stores it. The payload carries what a card needs (name, state, address) so no second request is made to know who is near.
 */
export type NearCity = { id: string; name: string; uf: string; slug: string };
/** [id, name, uf, slug, lat, lon, equivalent radius in km]: one row per municipality of the region that has products. */
export type NearRow = readonly [id: string, name: string, uf: string, slug: string, lat: number, lon: number, radiusKm: number];
export type NearPayload = { v: 1; region: string; geradoEm: string; cities: readonly NearRow[] };

/** How many places are offered: the closest first and two more, because the closest centroid is the right city about 8 times in 10 (98% within the first three). */
export const NEAR_SHOWN = 3;

/**
 * The places closest to a point, best first (at most `NEAR_SHOWN`), among the region's own. Empty when the point is not near any of them (more than 60 km
 * from every municipality's border: the visitor is far from the region) or the coordinate is not a valid one.
 */
export function nearbyPlaces(payload: NearPayload, lat: number, lon: number): NearCity[] {
  const byId = new Map<string, NearRow>(payload.cities.map((row) => [row[0], row]));
  const table: CentroidTable = { v: 1, fonte: "payload", geradoEm: payload.geradoEm, municipios: Object.fromEntries(payload.cities.map((r) => [r[0], [r[4], r[5], r[6]] as const])) };
  return nearestMunicipalities(table, lat, lon, { limit: NEAR_SHOWN }).flatMap(({ id }) => {
    const row = byId.get(id);
    return row ? [{ id, name: row[1], uf: row[2], slug: row[3] }] : [];
  });
}

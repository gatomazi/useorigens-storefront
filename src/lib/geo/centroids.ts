/**
 * "Which municipality is closest to this point?", answered from a small static table (data/geo/centroides.json, built by
 * scripts/build-centroids.mts, see docs/geo-centroides.md). PURE on purpose: no I/O, no Node, no `server-only`, so the
 * same code runs in the browser. The coordinate a visitor shares with the site is only ever fed to this function ON THE
 * DEVICE: it is never sent anywhere or stored.
 *
 * A table row is the municipality's area-weighted centroid and its "equivalent radius" (the radius of the circle with
 * the same area as the municipality). The radius is what makes the answer sane for big municipalities: a point can be
 * 40 km from the centroid of a 7,800 km² municipality (radius 50 km) and still be inside it, while a small neighbor's
 * centroid is closer. Ranking by distance to the centroid alone would give that point to the neighbor.
 *
 * Known limit: this is NOT point-in-polygon (the site ships no polygons). Near a border the closest centroid can be the
 * neighbor, and an irregular municipality's centroid can even fall outside of it.
 */

/** [latitude, longitude, equivalent radius in km]: lat/lon in degrees (4 decimals), radius in km (1 decimal). */
export type CentroidRow = readonly [lat: number, lon: number, radiusKm: number];

export type CentroidTable = {
  v: 1;
  /** Where the numbers come from, for humans ("IBGE malhas v3 (qualidade=minima)"). */
  fonte: string;
  /** Date the table was generated (YYYY-MM-DD). */
  geradoEm: string;
  /** IBGE municipality id (7 digits, as a string) → row. */
  municipios: Readonly<Record<string, CentroidRow>>;
};

export type NearestMunicipality = {
  /** IBGE municipality id (7 digits). */
  id: string;
  /** Great-circle distance from the point to the municipality's centroid, in km. */
  distanceKm: number;
  /** The point is within the municipality's equivalent radius of its centroid (distance <= radius). */
  inside: boolean;
};

export type NearestOptions = {
  /** Only consider these municipalities (e.g. the ids of one region). Ids missing from the table are ignored. Default: the whole table. */
  ids?: Iterable<string | number>;
  /** How many to return, best first. Default 3. */
  limit?: number;
  /** Ignore municipalities whose BORDER (centroid distance minus radius, never below 0) is farther than this. Default 60. */
  maxKm?: number;
};

const EARTH_RADIUS_KM = 6371.0088;
const DEG = Math.PI / 180;

/** Great-circle distance between two points in degrees, in km (haversine, spherical earth: error below 0.5%). */
export function haversineKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = (lat2 - lat1) * DEG;
  const dLon = (lon2 - lon1) * DEG;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * DEG) * Math.cos(lat2 * DEG) * Math.sin(dLon / 2) ** 2;
  // Rounding can push `a` a hair past 1 for antipodal points: clamp so asin never returns NaN.
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)));
}

/**
 * The closest municipalities to a point, best first: the ones whose circle (centroid + radius) contains the point come
 * first; then by how far the point is from the circle's edge; then by distance to the centroid (also what breaks ties
 * between two circles that both contain the point). Returns [] for an invalid coordinate or when nothing is within
 * `maxKm` of the border.
 */
export function nearestMunicipalities(table: Pick<CentroidTable, "municipios">, lat: number, lon: number, options: NearestOptions = {}): NearestMunicipality[] {
  const { ids, limit = 3, maxKm = 60 } = options;
  if (!isCoordinate(lat, lon)) return [];
  if (typeof limit !== "number" || !Number.isFinite(limit) || limit < 1) return [];
  if (typeof maxKm !== "number" || !Number.isFinite(maxKm) || maxKm < 0) return [];

  const rows = table.municipios;
  const found: (NearestMunicipality & { edgeKm: number })[] = [];
  const consider = (id: string) => {
    const row = Object.hasOwn(rows, id) ? rows[id] : undefined;
    if (!row) return;
    const [rowLat, rowLon, radiusKm] = row;
    if (!Number.isFinite(rowLat) || !Number.isFinite(rowLon) || !Number.isFinite(radiusKm)) return;
    // Cheap rejection without trigonometry: the great-circle distance is never shorter than the north-south part of it.
    const northSouthKm = Math.abs(lat - rowLat) * DEG * EARTH_RADIUS_KM;
    if (northSouthKm - radiusKm > maxKm) return;
    const distanceKm = haversineKm(lat, lon, rowLat, rowLon);
    const edgeKm = Math.max(0, distanceKm - radiusKm);
    if (edgeKm > maxKm) return;
    found.push({ id, distanceKm, inside: distanceKm <= radiusKm, edgeKm });
  };

  // A Set: the same id given twice must not come back twice.
  if (ids) for (const id of new Set(Array.from(ids, String))) consider(id);
  else for (const id of Object.keys(rows)) consider(id);

  found.sort((a, b) => Number(b.inside) - Number(a.inside) || a.edgeKm - b.edgeKm || a.distanceKm - b.distanceKm || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return found.slice(0, Math.floor(limit)).map(({ id, distanceKm, inside }) => ({ id, distanceKm, inside }));
}

/** Real numbers inside the valid range; anything else (NaN, Infinity, strings, null) is not a coordinate. */
function isCoordinate(lat: unknown, lon: unknown): boolean {
  return typeof lat === "number" && typeof lon === "number" && Number.isFinite(lat) && Number.isFinite(lon) && lat >= -90 && lat <= 90 && lon >= -180 && lon <= 180;
}

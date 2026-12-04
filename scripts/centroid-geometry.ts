// Geometry for scripts/build-centroids.mts: the area-weighted centroid and the "equivalent radius" of an IBGE municipality
// (GeoJSON Polygon / MultiPolygon, [longitude, latitude] in degrees). Pure (its only import is the haversine of the site's own lib), so tests/unit/centroids.test.ts
// can check it against shapes with a known answer. Development-time only: the site never imports this file.
//
// Method: each vertex goes to the SINUSOIDAL projection, x = (lon - lon0) * cos(lat), y = lat - lat0 (radians), which is
// "a flat map with cos(latitude)" and, unlike a single cos(lat0) for the whole shape, keeps AREAS exact, so the weights of
// the parts of a MultiPolygon (islands, enclaves) and the subtraction of holes are right even for a municipality as big as
// Altamira (PA). Then the shoelace (Gauss) formula gives each ring's signed area and centroid; a ring's centroid does not
// depend on its orientation, and the area is taken as an absolute value, so clockwise/counterclockwise rings do not matter.
// The first ring of a polygon is its outline (adds area); the following ones are holes (subtract area).
//
// One deliberate exception to "sum all the parts": a part of a MultiPolygon farther than REMOTE_PART_KM from the largest part
// (an oceanic island, such as Trindade, which IBGE files under Vitória, ES, 1,100 km offshore) is left out. Summed in, it drags the
// centroid of the city ~120 km into the Atlantic. Of the 41 MultiPolygons in the IBGE meshes only Vitória has such a part; every
// real part of a municipality (coastal islands, exclaves of a few dozen km) stays in.
import { haversineKm } from "../src/lib/geo/centroids";

export type Position = readonly number[];
export type Ring = readonly Position[];
export type PolygonGeometry = { type: "Polygon"; coordinates: readonly Ring[] };
export type MultiPolygonGeometry = { type: "MultiPolygon"; coordinates: readonly (readonly Ring[])[] };
export type AreaGeometry = PolygonGeometry | MultiPolygonGeometry;

export type Measure = {
  /** Centroid latitude, degrees. */
  lat: number;
  /** Centroid longitude, degrees. */
  lon: number;
  /** Area in km² (spherical earth, outlines minus holes). */
  areaKm2: number;
  /** Radius of the circle with the same area: sqrt(area / pi), in km. */
  radiusKm: number;
};

const EARTH_RADIUS_KM = 6371.0088;
const DEG = Math.PI / 180;
/** A detached part this far from the largest part is not "where the municipality is" (see the top of this file). */
const REMOTE_PART_KM = 150;

/** The shape a GeoJSON geometry must have to be measured. Anything else is a hard error: no silent guess. */
export function isAreaGeometry(value: unknown): value is AreaGeometry {
  if (typeof value !== "object" || value === null) return false;
  const g = value as { type?: unknown; coordinates?: unknown };
  return (g.type === "Polygon" || g.type === "MultiPolygon") && Array.isArray(g.coordinates) && g.coordinates.length > 0;
}

export function measureGeometry(geometry: AreaGeometry): Measure {
  const all: readonly (readonly Ring[])[] = geometry.type === "Polygon" ? [geometry.coordinates] : geometry.coordinates;
  return measurePolygons(withoutRemoteParts(all));
}

function withoutRemoteParts(polygons: readonly (readonly Ring[])[]): readonly (readonly Ring[])[] {
  if (polygons.length < 2) return polygons;
  const measured = polygons.map((polygon) => ({ polygon, measure: tryMeasure([polygon]) }));
  const main = measured.reduce((best, part) => ((part.measure?.areaKm2 ?? 0) > (best.measure?.areaKm2 ?? 0) ? part : best));
  if (!main.measure) return polygons;
  const { lat, lon } = main.measure;
  return measured.filter((part) => part.measure && haversineKm(lat, lon, part.measure.lat, part.measure.lon) <= REMOTE_PART_KM).map((part) => part.polygon);
}

/** A sliver with no area (all its points on a line) is not a part worth keeping or comparing. */
function tryMeasure(polygons: readonly (readonly Ring[])[]): Measure | null {
  try {
    return measurePolygons(polygons);
  } catch {
    return null;
  }
}

function measurePolygons(polygons: readonly (readonly Ring[])[]): Measure {
  // Reference point: the middle of the bounding box, so the projected numbers stay small (shoelace loses precision on big offsets).
  let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
  for (const polygon of polygons) {
    for (const ring of polygon) {
      for (const [lon, lat] of ring) {
        if (!Number.isFinite(lon) || !Number.isFinite(lat)) throw new Error("coordinate is not a finite number");
        if (lon < minLon) minLon = lon;
        if (lon > maxLon) maxLon = lon;
        if (lat < minLat) minLat = lat;
        if (lat > maxLat) maxLat = lat;
      }
    }
  }
  if (minLon === Infinity) throw new Error("geometry has no coordinates");
  const lon0 = (minLon + maxLon) / 2;
  const lat0 = (minLat + maxLat) / 2;

  let area = 0; // signed total in the projected plane (radians²), outlines positive and holes negative
  let sumX = 0;
  let sumY = 0;
  for (const polygon of polygons) {
    polygon.forEach((ring, index) => {
      const part = ringAreaAndCentroid(ring, lon0, lat0);
      if (!part) return;
      const weight = index === 0 ? part.area : -part.area;
      area += weight;
      sumX += weight * part.x;
      sumY += weight * part.y;
    });
  }
  if (!(area > 0)) throw new Error("geometry has no area");

  const lat = lat0 + sumY / area / DEG;
  const lon = lon0 + sumX / area / Math.cos(lat * DEG) / DEG;
  const areaKm2 = area * EARTH_RADIUS_KM ** 2;
  return { lat, lon, areaKm2, radiusKm: Math.sqrt(areaKm2 / Math.PI) };
}

/** Area (absolute) and centroid of one ring in the projected plane; null for a degenerate ring (all points on a line). */
function ringAreaAndCentroid(ring: Ring, lon0: number, lat0: number): { area: number; x: number; y: number } | null {
  const points = ring.map(([lon, lat]) => [(lon - lon0) * DEG * Math.cos(lat * DEG), (lat - lat0) * DEG] as const);
  if (points.length < 3) return null;
  let twiceArea = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < points.length; i++) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[(i + 1) % points.length]; // the wrap-around closes an open ring; a closed one adds a zero-length edge
    const cross = x1 * y2 - x2 * y1;
    twiceArea += cross;
    cx += (x1 + x2) * cross;
    cy += (y1 + y2) * cross;
  }
  if (Math.abs(twiceArea) < 1e-18) return null;
  return { area: Math.abs(twiceArea) / 2, x: cx / (3 * twiceArea), y: cy / (3 * twiceArea) };
}

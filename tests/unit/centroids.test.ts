import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import brasilData from "../../data/geo/municipios-brasil.json";
import municipiosData from "../../data/geo/municipios.json";
import { haversineKm, nearestMunicipalities, type CentroidTable } from "@/lib/geo/centroids";
import { isAreaGeometry, measureGeometry, type AreaGeometry } from "../../scripts/centroid-geometry";

// Read from disk (not `import`) on purpose: TypeScript would infer a type with 5,570 properties from a JSON import.
const table = JSON.parse(readFileSync(path.join(import.meta.dirname, "..", "..", "data", "geo", "centroides.json"), "utf8")) as CentroidTable;
const regionRows = municipiosData as unknown as [number, string, string, ...string[]][];
const brazilRows = brasilData as unknown as [string, string, string][];

/** The IBGE id of a municipality in the storefront regions' list, by name and state, so the expectations below read as places, not codes. */
const idOf = (name: string, uf: string): string => {
  const row = regionRows.find(([, n, u]) => n === name && u === uf);
  if (!row) throw new Error(`${name}/${uf} is not in data/geo/municipios.json`);
  return String(row[0]);
};

// scripts/build-centroids.mts, KNOWN_MESH_GAPS: IBGE lists Boa Esperança do Norte/MT but serves no mesh for it, so it has no row. When IBGE
// publishes it and the table is regenerated, the "gap" tests below fail on purpose: empty this list and KNOWN_MESH_GAPS together.
const MESH_GAPS = ["5101837"];

// Generous boxes [latMin, latMax, lonMin, lonMax] per state (about half a degree of margin around each state), written from the map and not from the
// table, so a centroid thrown into the ocean or into the wrong state is caught: an earlier version of the build placed Vitória (ES) 120 km at sea.
const UF_BOX: Record<string, [number, number, number, number]> = {
  AC: [-11.2, -7.0, -74.1, -66.5], AL: [-10.6, -8.7, -38.3, -35.0], AM: [-9.9, 2.3, -73.9, -56.0], AP: [-1.3, 4.6, -55.0, -49.8], BA: [-18.4, -8.4, -46.7, -37.2],
  CE: [-7.9, -2.7, -41.5, -37.2], DF: [-16.1, -15.4, -48.4, -47.2], ES: [-21.4, -17.8, -41.9, -39.6], GO: [-19.6, -12.3, -53.3, -45.8], MA: [-10.3, -1.0, -48.8, -41.7],
  MG: [-23.0, -14.1, -51.1, -39.8], MS: [-24.1, -17.1, -58.2, -50.9], MT: [-18.1, -7.3, -61.7, -50.1], PA: [-9.9, 2.7, -58.9, -46.0], PB: [-8.4, -5.9, -38.8, -34.7],
  PE: [-9.6, -3.7, -41.4, -32.0], PI: [-11.0, -2.7, -46.0, -40.3], PR: [-26.8, -22.4, -54.7, -48.0], RJ: [-23.4, -20.7, -45.1, -40.9], RN: [-7.1, -4.7, -38.7, -34.9],
  RO: [-13.8, -8.7, -66.9, -59.7], RR: [-1.7, 5.3, -64.9, -58.8], RS: [-33.8, -27.0, -57.7, -49.6], SC: [-29.4, -25.9, -53.9, -48.3], SE: [-11.6, -9.4, -38.3, -36.3],
  SP: [-25.4, -19.7, -53.2, -44.1], TO: [-13.5, -5.1, -50.8, -45.6],
};
/** IBGE's numeric code of each state = the first two digits of every municipality id in it. */
const UF_CODE: Record<string, string> = {
  RO: "11", AC: "12", AM: "13", RR: "14", PA: "15", AP: "16", TO: "17", MA: "21", PI: "22", CE: "23", RN: "24", PB: "25", PE: "26", AL: "27", SE: "28",
  BA: "29", MG: "31", ES: "32", RJ: "33", SP: "35", PR: "41", SC: "42", RS: "43", MS: "50", MT: "51", GO: "52", DF: "53",
};

describe("centroid table (data/geo/centroides.json)", () => {
  test("given the generated file, when read, then it declares its version, source and date", () => {
    expect(table.v).toBe(1);
    expect(table.fonte).toMatch(/^IBGE malhas v3 \(qualidade=\w+\)$/);
    expect(table.geradoEm).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  test("given every municipality of the three storefront regions, when looked up, then each has a row (the one declared mesh gap aside)", () => {
    const missing = regionRows.map(([id]) => String(id)).filter((id) => !table.municipios[id]);
    expect(missing).toEqual(MESH_GAPS);
  });

  test("given every municipality of Brazil, when looked up, then each has a row (the declared mesh gap aside) and the table has no stranger", () => {
    const all = new Set(brazilRows.map(([id]) => id));
    expect(brazilRows.map(([id]) => id).filter((id) => !table.municipios[id])).toEqual(MESH_GAPS);
    expect(Object.keys(table.municipios).filter((id) => !all.has(id))).toEqual([]);
  });

  test("given every row, when checked, then the coordinates fall inside Brazil, inside the box of the state the id belongs to, and carry the stored precision", () => {
    const problems: string[] = [];
    for (const [id, name, uf] of brazilRows) {
      const row = table.municipios[id];
      if (!row) continue;
      const [lat, lon, radius] = row;
      const [latMin, latMax, lonMin, lonMax] = UF_BOX[uf];
      if (!id.startsWith(UF_CODE[uf])) problems.push(`${name}/${uf}: id ${id} does not start with the state code ${UF_CODE[uf]}`);
      if (!(lat >= latMin && lat <= latMax && lon >= lonMin && lon <= lonMax)) problems.push(`${name}/${uf}: ${lat},${lon} is outside the box of ${uf}`);
      if (!(Number.isFinite(lat) && Number.isFinite(lon) && Number.isFinite(radius))) problems.push(`${name}/${uf}: not finite`);
      if (lat !== Number(lat.toFixed(4)) || lon !== Number(lon.toFixed(4)) || radius !== Number(radius.toFixed(1))) problems.push(`${name}/${uf}: more decimals than 4/4/1`);
    }
    expect(problems).toEqual([]);
  });

  test("given every row, when checked, then the radius is positive and plausible (Altamira, the largest municipality, is about 226 km)", () => {
    const radii = Object.values(table.municipios).map((row) => row[2]);
    expect(Math.min(...radii)).toBeGreaterThan(0);
    expect(Math.max(...radii)).toBeLessThan(300);
    // Spot checks against the territorial areas IBGE publishes (area = pi * radius^2, within the mesh's tolerance).
    const areaOf = (name: string, uf: string) => {
      const id = brazilRows.find(([, n, u]) => n === name && u === uf)![0];
      return Math.PI * table.municipios[id][2] ** 2;
    };
    expect(areaOf("Porto Alegre", "RS")).toBeGreaterThan(470);
    expect(areaOf("Porto Alegre", "RS")).toBeLessThan(520);
    expect(areaOf("Taboão da Serra", "SP")).toBeGreaterThan(18); // 20 km²; the coarsest IBGE mesh turns it into a 0.6 km² quadrilateral
    expect(areaOf("Altamira", "PA")).toBeGreaterThan(155_000);
    expect(areaOf("Altamira", "PA")).toBeLessThan(165_000);
  });
});

describe("haversineKm", () => {
  test("given two points, when measured, then it is the great-circle distance in km, symmetric, and zero for the same point", () => {
    expect(haversineKm(-30.0346, -51.2177, -25.4284, -49.2733)).toBeGreaterThan(540); // Porto Alegre to Curitiba, about 546 km
    expect(haversineKm(-30.0346, -51.2177, -25.4284, -49.2733)).toBeLessThan(552);
    expect(haversineKm(-30.0346, -51.2177, -25.4284, -49.2733)).toBeCloseTo(haversineKm(-25.4284, -49.2733, -30.0346, -51.2177), 9);
    expect(haversineKm(-10, -50, -10, -50)).toBe(0);
    expect(haversineKm(0, 0, 1, 0)).toBeCloseTo(111.2, 0); // one degree of latitude
  });
  test("given opposite points of the globe, when measured, then it is half the circumference, never NaN", () => {
    expect(haversineKm(0, 0, 0, 180)).toBeCloseTo(20015.1, 0);
    expect(haversineKm(90, 0, -90, 0)).toBeCloseTo(20015.1, 0);
  });
});

describe("nearestMunicipalities: real places", () => {
  // Each point is a city center; the first answer must be that city (the polygon of every one of them contains the point, checked against the IBGE mesh).
  test.each([
    ["Porto Alegre", "RS", -30.0346, -51.2177],
    ["Curitiba", "PR", -25.4284, -49.2733],
    ["Florianópolis", "SC", -27.5954, -48.548],
    ["Gramado", "RS", -29.3788, -50.8739], // Canela, its twin, is 10 km away
    ["Foz do Iguaçu", "PR", -25.5163, -54.5854],
    ["Joinville", "SC", -26.3045, -48.8487],
    ["Cuiabá", "MT", -15.6014, -56.0979], // Várzea Grande has the closer centroid: see the "big municipality" test below
    ["Goiânia", "GO", -16.6869, -49.2648],
    ["Manaus", "AM", -3.119, -60.0217], // its centroid is 61 km away, right at the edge of its own radius (60 km): see the "big municipality" test below
    ["Brasília", "DF", -15.7939, -47.8828],
  ])("given the center of %s/%s, when looking for the nearest municipality, then it is the first answer", (name, uf, lat, lon) => {
    const [first] = nearestMunicipalities(table, lat, lon);
    expect(first.id).toBe(idOf(name, uf));
  });

  // KNOWN LIMIT, not a bug to fix here: the centroid is not the city. Both cities sit at the edge of a municipality much larger than the urban area
  // (Campo Grande is 62 km from its own centroid, radius 51 km; Belém has half its territory in islands, so its centroid is 24 km away, radius 18 km)
  // and a neighbor ranks first (Jaraguari; Barcarena, whose circle covers the point). The right municipality is still among the three answers, which is
  // what a "did you mean" list needs; telling them apart for good needs the municipality SEAT, which this table does not have (docs/geo-centroides.md).
  test.each([
    ["Campo Grande", "MS", -20.4697, -54.6201],
    ["Belém", "PA", -1.4558, -48.4902],
  ])("given the center of %s/%s, a city off its municipality's centroid, when looking for the nearest, then it is among the three answers (not necessarily the first)", (name, uf, lat, lon) => {
    expect(nearestMunicipalities(table, lat, lon).map((m) => m.id)).toContain(idOf(name, uf));
  });
});

describe("nearestMunicipalities: a big municipality is not stolen by a small neighbor with the closer centroid", () => {
  // Real case 1, the "inside the radius" rule. The point is the center of Cuiabá (inside its polygon, checked against the IBGE mesh). Cuiabá's centroid is
  // 29.9 km away (radius 37.2 km: the point is inside the circle). Várzea Grande's centroid is closer, 16.1 km, but its radius is 15.2 km: outside by 0.9 km.
  // By distance to the centroid alone Várzea Grande would win.
  test("given the center of Cuiabá, when the centroid of Várzea Grande is closer, then Cuiabá still wins because the point is inside its radius", () => {
    const [lat, lon] = [-15.6014, -56.0979];
    const cuiaba = idOf("Cuiabá", "MT");
    const varzeaGrande = "5108402";
    const closest = Object.entries(table.municipios).reduce((best, [id, row]) => (haversineKm(lat, lon, row[0], row[1]) < best.d ? { id, d: haversineKm(lat, lon, row[0], row[1]) } : best), { id: "", d: Infinity });
    expect(closest.id).toBe(varzeaGrande); // the trap exists: plain "nearest centroid" picks the neighbor
    const [first, second] = nearestMunicipalities(table, lat, lon);
    expect(first).toMatchObject({ id: cuiaba, inside: true });
    expect(first.distanceKm).toBeGreaterThan(second.distanceKm);
    expect(second).toMatchObject({ id: varzeaGrande, inside: false });
  });

  // Real case 2, the "distance to the edge" rule. The point is the center of Manaus (inside its polygon). Manaus' centroid is 60.9 km away, 0.5 km past its
  // radius (60.4 km): no circle contains the point. Careiro da Várzea's centroid is 10 km closer (50.5 km) but its radius is 29 km, so it is 21.5 km from its
  // edge against Manaus' 0.5 km: the nearest EDGE wins, not the nearest centroid.
  test("given the center of Manaus, when no circle contains the point, then the nearest edge wins over the nearest centroid", () => {
    const [lat, lon] = [-3.119, -60.0217];
    const [first, second] = nearestMunicipalities(table, lat, lon);
    expect(first).toMatchObject({ id: idOf("Manaus", "AM"), inside: false });
    expect(second.id).toBe("1301159"); // Careiro da Várzea
    expect(second.distanceKm).toBeLessThan(first.distanceKm);
  });

  test("given points all over the country, when ranked, then the answers always follow the rule: inside first, then nearest edge, then nearest centroid", () => {
    const points: [number, number][] = [[-23.5505, -46.6333], [-22.9068, -43.1729], [-12.9714, -38.5014], [-27.6, -48.2], [-15.6014, -56.0979], [-3.119, -60.0217], [-29.3788, -50.8739], [-30.0346, -51.2177]];
    for (const [lat, lon] of points) {
      const result = nearestMunicipalities(table, lat, lon, { limit: 10, maxKm: 200 });
      expect(result.length).toBeGreaterThan(3);
      const key = (m: (typeof result)[number]) => [m.inside ? 0 : 1, Math.max(0, m.distanceKm - table.municipios[m.id][2]), m.distanceKm];
      for (let i = 1; i < result.length; i++) {
        const [a, b] = [key(result[i - 1]), key(result[i])];
        const ordered = a[0] < b[0] || (a[0] === b[0] && (a[1] < b[1] || (a[1] === b[1] && a[2] <= b[2])));
        expect(ordered, `${lat},${lon}: ${result[i - 1].id} before ${result[i].id}`).toBe(true);
      }
    }
  });
});

describe("nearestMunicipalities: the ranking rule on a small made-up table", () => {
  // A is a big circle, B and C small ones. At the equator 0.1 degree of longitude is 11.1 km.
  const fake: Pick<CentroidTable, "municipios"> = { municipios: { A: [0, 0, 50], B: [0, 0.3, 5], C: [0, 0.6, 5], D: [0, 3, 5] } };

  test("given a circle that contains the point and a nearer centroid that does not, when ranked, then the circle that contains the point wins", () => {
    // 27.8 km from A's centroid (inside its 50 km radius); 5.6 km from B's, 0.6 km past B's 5 km radius.
    const result = nearestMunicipalities(fake, 0, 0.25);
    expect(result.map((m) => [m.id, m.inside])).toEqual([["A", true], ["B", false], ["C", false]]);
  });

  test("given a point inside two circles, when ranked, then the nearer centroid wins the tie", () => {
    // 31.1 km from A's centroid (inside), 2.2 km from B's (inside its 5 km radius too).
    const result = nearestMunicipalities(fake, 0, 0.28);
    expect(result.map((m) => [m.id, m.inside])).toEqual([["B", true], ["A", true], ["C", false]]);
  });

  test("given a point outside every circle, when ranked, then the smaller distance to the edge wins, not the smaller distance to the centroid", () => {
    // 0.7 degrees = 77.9 km from A's centroid (28 km past the edge), 44.5 km from B (39.5 km past), 11.1 km from C (6.1 km past): C, then A, then B.
    const result = nearestMunicipalities(fake, 0, 0.7, { maxKm: 100 });
    expect(result.map((m) => m.id)).toEqual(["C", "A", "B"]);
    expect(result.every((m) => !m.inside)).toBe(true);
  });

  test("given maxKm, when a municipality's edge is farther than that, then it is left out", () => {
    expect(nearestMunicipalities(fake, 0, 0.7, { maxKm: 10 }).map((m) => m.id)).toEqual(["C"]);
    expect(nearestMunicipalities(fake, 0, 0.7, { maxKm: 5 })).toEqual([]);
    expect(nearestMunicipalities(fake, 0, 0.28, { maxKm: 0 }).map((m) => m.id)).toEqual(["B", "A"]); // maxKm 0: only the circles that contain the point
  });

  test("given limit, when set, then only that many come back, best first", () => {
    expect(nearestMunicipalities(fake, 0, 0.28, { limit: 1 }).map((m) => m.id)).toEqual(["B"]);
    expect(nearestMunicipalities(fake, 0, 0.28, { limit: 2.9 }).map((m) => m.id)).toEqual(["B", "A"]);
    expect(nearestMunicipalities(fake, 0, 0.28, { limit: 0 })).toEqual([]);
    expect(nearestMunicipalities(fake, 0, 0.28, { limit: -1 })).toEqual([]);
    expect(nearestMunicipalities(fake, 0, 0.28, { limit: Number.NaN })).toEqual([]);
  });

  test("given two municipalities in exactly the same place, when ranked, then the order is stable (by id)", () => {
    const twins: Pick<CentroidTable, "municipios"> = { municipios: { "2": [10, 10, 5], "1": [10, 10, 5] } };
    expect(nearestMunicipalities(twins, 10, 10).map((m) => m.id)).toEqual(["1", "2"]);
  });

  test("given a damaged row, when ranked, then it is skipped instead of poisoning the answer", () => {
    const damaged = { municipios: { A: [0, 0, 50], X: [Number.NaN, 0, 5] } } as unknown as Pick<CentroidTable, "municipios">;
    expect(nearestMunicipalities(damaged, 0, 0.1).map((m) => m.id)).toEqual(["A"]);
  });
});

describe("nearestMunicipalities: nothing nearby, invalid input and filters", () => {
  test("given a point in the middle of the Atlantic, when looking, then there is no answer", () => {
    expect(nearestMunicipalities(table, -25, -35)).toEqual([]);
    expect(nearestMunicipalities(table, -28, -46)).toEqual([]); // 250 km off the coast of Santa Catarina
  });

  test("given a point in another country, when looking, then there is no answer", () => {
    expect(nearestMunicipalities(table, -25.2637, -57.5759)).toEqual([]); // Asunción
    expect(nearestMunicipalities(table, -34.6, -58.4)).toEqual([]); // Buenos Aires
    expect(nearestMunicipalities(table, 90, 0)).toEqual([]); // valid coordinate (the pole), nowhere near
  });

  test("given a point at sea but near the coast, when looking, then the answer is the coastal municipality, and a shorter maxKm drops it", () => {
    const near = nearestMunicipalities(table, -27.6, -48.2); // about 30 km east of Florianópolis' centroid
    expect(near[0]).toMatchObject({ id: idOf("Florianópolis", "SC"), inside: false });
    expect(nearestMunicipalities(table, -27.6, -48.2, { maxKm: 5 })).toEqual([]);
  });

  test.each([
    ["NaN latitude", Number.NaN, -51],
    ["NaN longitude", -30, Number.NaN],
    ["infinite latitude", Number.POSITIVE_INFINITY, -51],
    ["infinite longitude", -30, Number.NEGATIVE_INFINITY],
    ["latitude 91", 91, -51],
    ["latitude -91", -91, -51],
    ["longitude 181", -30, 181],
    ["longitude -181", -30, -181],
    ["string latitude", "-30.0346" as unknown as number, -51.2177],
    ["string longitude", -30.0346, "-51.2177" as unknown as number],
    ["null", null as unknown as number, null as unknown as number],
    ["undefined", undefined as unknown as number, undefined as unknown as number],
  ])("given an invalid coordinate (%s), when looking, then there is no answer and nothing throws", (_label, lat, lon) => {
    expect(nearestMunicipalities(table, lat, lon)).toEqual([]);
  });

  test("given an invalid maxKm, when looking at a valid point, then there is no answer", () => {
    expect(nearestMunicipalities(table, -30.0346, -51.2177, { maxKm: -1 })).toEqual([]);
    expect(nearestMunicipalities(table, -30.0346, -51.2177, { maxKm: Number.NaN })).toEqual([]);
  });

  test("given ids, when set, then only those municipalities are considered", () => {
    const [lat, lon] = [-15.6014, -56.0979]; // center of Cuiabá
    const varzeaGrande = "5108402";
    expect(nearestMunicipalities(table, lat, lon, { ids: [varzeaGrande] }).map((m) => m.id)).toEqual([varzeaGrande]);
    expect(nearestMunicipalities(table, lat, lon, { ids: new Set([varzeaGrande, idOf("Cuiabá", "MT")]) }).map((m) => m.id)).toEqual([idOf("Cuiabá", "MT"), varzeaGrande]);
    expect(nearestMunicipalities(table, lat, lon, { ids: [Number(varzeaGrande)] }).map((m) => m.id)).toEqual([varzeaGrande]); // numeric ids, as municipios.json has them
  });

  test("given the ids of one region, when the point is in another, then there is no answer", () => {
    const sul = regionRows.filter(([, , uf]) => ["PR", "SC", "RS"].includes(uf)).map(([id]) => String(id));
    expect(sul).toHaveLength(1191);
    expect(nearestMunicipalities(table, -15.6014, -56.0979, { ids: sul })).toEqual([]); // Cuiabá
    expect(nearestMunicipalities(table, -30.0346, -51.2177, { ids: sul })[0].id).toBe(idOf("Porto Alegre", "RS"));
  });

  test("given repeated, unknown or hostile ids, when set, then they are ignored or counted once", () => {
    const porto = idOf("Porto Alegre", "RS");
    expect(nearestMunicipalities(table, -30.0346, -51.2177, { ids: [porto, porto, porto] })).toHaveLength(1);
    expect(nearestMunicipalities(table, -30.0346, -51.2177, { ids: ["0000000", "constructor", "__proto__", "toString"] })).toEqual([]);
    expect(nearestMunicipalities(table, -30.0346, -51.2177, { ids: [] })).toEqual([]);
  });

  test("given a boundary coordinate, when looking, then it is valid (latitude 90, longitude 180)", () => {
    expect(() => nearestMunicipalities(table, -90, 180)).not.toThrow();
    expect(nearestMunicipalities(table, 0, -180)).toEqual([]);
  });
});

describe("measureGeometry (scripts/centroid-geometry.ts, the build's geometry)", () => {
  const box = (lon1: number, lat1: number, lon2: number, lat2: number) => [[lon1, lat1], [lon2, lat1], [lon2, lat2], [lon1, lat2], [lon1, lat1]];
  const R = 6371.0088;
  const sphericalBoxKm2 = (latDeg1: number, latDeg2: number, lonSpanDeg: number) => R * R * ((lonSpanDeg * Math.PI) / 180) * (Math.sin((latDeg2 * Math.PI) / 180) - Math.sin((latDeg1 * Math.PI) / 180));

  test("given a one-degree square on the equator, when measured, then the centroid is its middle and the area the spherical one", () => {
    const m = measureGeometry({ type: "Polygon", coordinates: [box(10, -0.5, 11, 0.5)] });
    expect(m.lat).toBeCloseTo(0, 4);
    expect(m.lon).toBeCloseTo(10.5, 4);
    expect(m.areaKm2 / sphericalBoxKm2(-0.5, 0.5, 1)).toBeCloseTo(1, 3);
    expect(m.radiusKm).toBeCloseTo(Math.sqrt(m.areaKm2 / Math.PI), 9);
  });

  test("given a square far from the equator, when measured, then the area still matches the sphere (the projection keeps areas)", () => {
    const m = measureGeometry({ type: "Polygon", coordinates: [box(-52, -30, -51, -29)] });
    expect(m.areaKm2 / sphericalBoxKm2(-30, -29, 1)).toBeCloseTo(1, 3);
    expect(m.lat).toBeCloseTo(-29.5, 2);
    expect(m.lon).toBeCloseTo(-51.5, 3);
  });

  test("given the same ring clockwise and counterclockwise, when measured, then the answer is the same", () => {
    const ring = box(-50, -20, -49, -19);
    const a = measureGeometry({ type: "Polygon", coordinates: [ring] });
    const b = measureGeometry({ type: "Polygon", coordinates: [[...ring].reverse()] });
    expect(b.lat).toBeCloseTo(a.lat, 9);
    expect(b.lon).toBeCloseTo(a.lon, 9);
    expect(b.areaKm2).toBeCloseTo(a.areaKm2, 6);
  });

  test("given a polygon with a hole off to the east, when measured, then the area loses the hole and the centroid moves west", () => {
    const solid = measureGeometry({ type: "Polygon", coordinates: [box(-50, -21, -48, -19)] });
    const holed = measureGeometry({ type: "Polygon", coordinates: [box(-50, -21, -48, -19), box(-48.8, -20.2, -48.2, -19.8)] });
    expect(holed.areaKm2).toBeLessThan(solid.areaKm2);
    expect(holed.areaKm2 / (solid.areaKm2 - measureGeometry({ type: "Polygon", coordinates: [box(-48.8, -20.2, -48.2, -19.8)] }).areaKm2)).toBeCloseTo(1, 3);
    expect(holed.lon).toBeLessThan(solid.lon);
  });

  test("given a MultiPolygon of a big and a small part, when measured, then the centroid is weighted by area, toward the big one", () => {
    const m = measureGeometry({ type: "MultiPolygon", coordinates: [[box(-50, -20, -49, -19)], [box(-48.5, -20, -48.4, -19.9)]] });
    expect(m.lon).toBeGreaterThan(-49.5);
    expect(m.lon).toBeLessThan(-49.4); // between the big part's middle (-49.5) and the small one (-48.45), much nearer the big one
  });

  test("given a part far out at sea (an oceanic island attached to a city), when measured, then it does not drag the centroid", () => {
    // The Vitória (ES) case: the city plus Trindade island 1,100 km east of it. Summed in, the centroid would sit about 120 km offshore.
    const city = box(-40.4, -20.4, -40.2, -20.2);
    const island = box(-29.4, -20.55, -29.3, -20.5);
    const alone = measureGeometry({ type: "Polygon", coordinates: [city] });
    const withIsland = measureGeometry({ type: "MultiPolygon", coordinates: [[city], [island]] });
    expect(haversineKm(alone.lat, alone.lon, withIsland.lat, withIsland.lon)).toBeLessThan(0.01);
    expect(withIsland.areaKm2).toBeCloseTo(alone.areaKm2, 6);
  });

  test("given a part next to the main one (an island or exclave a few dozen km away), when measured, then it still counts", () => {
    const main = box(-50, -20, -49, -19);
    const near = box(-48.5, -20, -48.2, -19.7); // about 55 km east
    const alone = measureGeometry({ type: "Polygon", coordinates: [main] });
    const both = measureGeometry({ type: "MultiPolygon", coordinates: [[main], [near]] });
    expect(both.areaKm2).toBeGreaterThan(alone.areaKm2);
    expect(both.lon).toBeGreaterThan(alone.lon);
  });

  test("given a geometry with no area or bad numbers, when measured, then it fails loudly instead of guessing", () => {
    expect(() => measureGeometry({ type: "Polygon", coordinates: [[[0, 0], [1, 0], [2, 0], [0, 0]]] })).toThrow(/no area/);
    expect(() => measureGeometry({ type: "Polygon", coordinates: [[[0, 0], [Number.NaN, 1], [2, 2], [0, 0]]] })).toThrow(/finite/);
    expect(() => measureGeometry({ type: "Polygon", coordinates: [] } as AreaGeometry)).toThrow();
  });

  test("given assorted values, when checked as an area geometry, then only a non-empty Polygon or MultiPolygon passes", () => {
    expect(isAreaGeometry({ type: "Polygon", coordinates: [box(0, 0, 1, 1)] })).toBe(true);
    expect(isAreaGeometry({ type: "MultiPolygon", coordinates: [[box(0, 0, 1, 1)]] })).toBe(true);
    expect(isAreaGeometry({ type: "Point", coordinates: [0, 0] })).toBe(false);
    expect(isAreaGeometry({ type: "Polygon", coordinates: [] })).toBe(false);
    expect(isAreaGeometry(null)).toBe(false);
  });
});

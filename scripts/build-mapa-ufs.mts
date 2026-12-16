// Builds data/geo/mapa-ufs.json: the 27 state outlines of the interactive map (/mapa), from the public IBGE state mesh (malhas v3).
// Run explicitly, never at request time or as part of `next build`; the site only reads the generated file (src/app/api/mapa/estados).
// Same convention as scripts/build-centroids.mts: public endpoint, deterministic output.
//
//   npx tsx scripts/build-mapa-ufs.mts                        # quality "intermediaria" (default, ~250 KB raw, ~90 KB after rounding)
//   npx tsx scripts/build-mapa-ufs.mts --qualidade=minima     # ~100 KB raw, but angular once you zoom into a state
//
// Output: a GeoJSON FeatureCollection, one Feature per state, `properties = { uf, nome, label: [lon, lat], bbox: [w, s, e, n] }`.
// `label` is the area-weighted centroid (scripts/centroid-geometry.ts, the same one the municipal table uses); coordinates are rounded
// to 3 decimals (~100 m), far below what a state-sized shape can show.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { BRAZIL_UF_NAMES } from "../src/lib/geo/brazil-cities";
import { isAreaGeometry, measureGeometry, type AreaGeometry } from "./centroid-geometry";

const ROOT = path.join(import.meta.dirname, "..");
const OUTPUT_PATH = path.join(ROOT, "data", "geo", "mapa-ufs.json");
const QUALITY = process.argv.find((a) => a.startsWith("--qualidade="))?.split("=")[1] ?? "intermediaria";
if (QUALITY !== "minima" && QUALITY !== "intermediaria" && QUALITY !== "maxima") throw new Error(`unknown quality "${QUALITY}"`);

// IBGE numbers the states (the mesh's `codarea`); the first two digits of every municipality id are that number.
const municipios = JSON.parse(await readFile(path.join(ROOT, "data", "geo", "municipios-brasil.json"), "utf8")) as [string, string, string][];
const ufOfCode = new Map<string, string>();
for (const [id, , uf] of municipios) ufOfCode.set(id.slice(0, 2), uf);

const url = `https://servicodados.ibge.gov.br/api/v3/malhas/paises/BR?intrarregiao=UF&formato=application/vnd.geo+json&qualidade=${QUALITY}`;
const res = await fetch(url, { signal: AbortSignal.timeout(90_000) });
if (!res.ok) throw new Error(`IBGE answered ${res.status} for ${url}`);
const mesh = (await res.json()) as { features?: { properties?: { codarea?: unknown }; geometry?: unknown }[] };
if (!Array.isArray(mesh.features)) throw new Error("IBGE mesh without features");

const round = (n: number) => Math.round(n * 1000) / 1000;
type Ring = number[][];
/** Rounds a ring and drops the vertices that collapse onto the previous one; a ring left with fewer than 4 positions is dropped. */
function roundRing(ring: readonly (readonly number[])[]): Ring | null {
  const out: Ring = [];
  for (const [lon, lat] of ring) {
    const p = [round(lon), round(lat)];
    const last = out.at(-1);
    if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p);
  }
  return out.length >= 4 ? out : null;
}
function roundGeometry(g: AreaGeometry): AreaGeometry {
  const polygon = (rings: readonly (readonly (readonly number[])[])[]) => rings.map(roundRing).filter((r): r is Ring => r !== null);
  return g.type === "Polygon"
    ? { type: "Polygon", coordinates: polygon(g.coordinates) }
    : { type: "MultiPolygon", coordinates: g.coordinates.map(polygon).filter((rings) => rings.length > 0) };
}
function bboxOf(g: AreaGeometry): [number, number, number, number] {
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  const polygons = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
  for (const rings of polygons) for (const [lon, lat] of rings[0]) { w = Math.min(w, lon); e = Math.max(e, lon); s = Math.min(s, lat); n = Math.max(n, lat); }
  return [w, s, e, n];
}

const features = mesh.features.map((f) => {
  const code = String(f.properties?.codarea ?? "");
  const uf = ufOfCode.get(code);
  if (!uf) throw new Error(`state code "${code}" matches no municipality id: refresh data/geo/municipios-brasil.json`);
  if (!isAreaGeometry(f.geometry)) throw new Error(`${uf}: geometry is not a Polygon/MultiPolygon`);
  const geometry = roundGeometry(f.geometry);
  const { lat, lon } = measureGeometry(geometry);
  return { type: "Feature", properties: { uf, nome: BRAZIL_UF_NAMES[uf] ?? uf, label: [round(lon), round(lat)], bbox: bboxOf(geometry) }, geometry };
});
if (features.length !== 27) throw new Error(`expected 27 states, got ${features.length}`);
features.sort((a, b) => a.properties.uf.localeCompare(b.properties.uf));

const text = JSON.stringify({ type: "FeatureCollection", features });
await writeFile(OUTPUT_PATH, text + "\n");
console.log(`${features.length} states, ${(text.length / 1024).toFixed(0)} KB -> ${path.relative(ROOT, OUTPUT_PATH)}`);

// Builds data/geo/mapa-divisas-<região>.json: the borders BETWEEN municipalities drawn inside the states of the interactive map (/mapa),
// from the public IBGE municipal mesh (malhas v3, TopoJSON). Run explicitly, never at request time or as part of `next build`; the site only
// reads the generated file (src/app/api/mapa/[region]/divisas). Same convention as scripts/build-mapa-ufs.mts.
//
//   npx tsx scripts/build-mapa-divisas.mts                          # Sul, quality "minima" (~226 KB raw, ~57 KB gzip)
//   npx tsx scripts/build-mapa-divisas.mts --regiao=norte           # another region
//   npx tsx scripts/build-mapa-divisas.mts --qualidade=intermediaria  # smoother, but ~770 KB raw / ~194 KB gzip for the Sul
//
// Output: a GeoJSON FeatureCollection, one Feature per state, `properties = { uf }`, `geometry = MultiLineString`.
//
// Why shared arcs and not the municipal polygons: in a TopoJSON every border between two municipalities is ONE arc, used by both of them. Keeping
// the arcs used by two or more geometries gives each border exactly once (a polygon layer would draw it twice, and a translucent line doubles its
// opacity there) and leaves out the state outline and the coast, which the state layers already draw. The IBGE grid is the only simplification:
// it is already coarse, a Douglas-Peucker pass on top removed under 10% of the points of the finer quality.
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { REGIONS, type RegionSlug } from "../src/lib/geo/regions";

const ROOT = path.join(import.meta.dirname, "..");
const arg = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split("=")[1];
const REGIAO = (arg("regiao") ?? "sul") as RegionSlug;
const QUALITY = arg("qualidade") ?? "minima";
if (!(REGIAO in REGIONS)) throw new Error(`unknown region "${REGIAO}"`);
if (QUALITY !== "minima" && QUALITY !== "intermediaria" && QUALITY !== "maxima") throw new Error(`unknown quality "${QUALITY}"`);
const OUTPUT_PATH = path.join(ROOT, "data", "geo", `mapa-divisas-${REGIAO}.json`);

// IBGE numbers the states; the first two digits of every municipality id are that number.
const municipios = JSON.parse(await readFile(path.join(ROOT, "data", "geo", "municipios-brasil.json"), "utf8")) as [string, string, string][];
const codeOfUf = new Map<string, string>();
const countOfUf = new Map<string, number>();
for (const [id, , uf] of municipios) {
  codeOfUf.set(uf, id.slice(0, 2));
  countOfUf.set(uf, (countOfUf.get(uf) ?? 0) + 1);
}

// Municipalities the table knows and the published IBGE mesh does not (yet): Boa Esperança do Norte (MT) was created in 2025. It has no borders to
// draw and no centroid either (data/geo/centroides.json), so it is missing from the map as a whole, not only from its borders.
const SEM_MALHA: Readonly<Record<string, number>> = { MT: 1 };

type Geometry = { type: string; arcs?: unknown };
type Topology = {
  transform: { scale: [number, number]; translate: [number, number] };
  arcs: [number, number][][];
  objects: Record<string, { type: string; geometries?: Geometry[] }>;
};

/** Delta-decodes the quantized arcs into [lon, lat], rounded to 3 decimals (~100 m) with consecutive duplicates dropped. */
function decodeArcs(topology: Topology): number[][][] {
  const [sx, sy] = topology.transform.scale;
  const [tx, ty] = topology.transform.translate;
  const round = (n: number) => Math.round(n * 1000) / 1000;
  return topology.arcs.map((arc) => {
    let x = 0;
    let y = 0;
    const out: number[][] = [];
    for (const [dx, dy] of arc) {
      x += dx;
      y += dy;
      const p = [round(x * sx + tx), round(y * sy + ty)];
      const last = out.at(-1);
      if (!last || last[0] !== p[0] || last[1] !== p[1]) out.push(p);
    }
    return out;
  });
}

/** Every arc index a geometry uses (a negative index is the same arc walked backwards: `~i`). */
function arcsOf(geometry: Geometry): Set<number> {
  const used = new Set<number>();
  const walk = (a: unknown): void => {
    if (typeof a === "number") used.add(a < 0 ? ~a : a);
    else if (Array.isArray(a)) a.forEach(walk);
  };
  walk(geometry.arcs);
  return used;
}

const features = [];
let totalPoints = 0;
for (const uf of REGIONS[REGIAO].ufs) {
  const code = codeOfUf.get(uf);
  if (!code) throw new Error(`no municipality id for ${uf}: refresh data/geo/municipios-brasil.json`);
  const url = `https://servicodados.ibge.gov.br/api/v3/malhas/estados/${code}?intrarregiao=municipio&qualidade=${QUALITY}&formato=application/json`;
  const res = await fetch(url, { signal: AbortSignal.timeout(90_000) });
  if (!res.ok) throw new Error(`IBGE answered ${res.status} for ${url}`);
  const topology = (await res.json()) as Topology;
  if (topology.arcs === undefined || topology.transform === undefined) throw new Error(`IBGE mesh for ${uf} is not a quantized TopoJSON`);

  const geometries = Object.values(topology.objects).flatMap((o) => o.geometries ?? []);
  const esperados = (countOfUf.get(uf) ?? 0) - (SEM_MALHA[uf] ?? 0);
  if (geometries.length !== esperados) {
    throw new Error(`${uf}: the mesh has ${geometries.length} municipalities, the municipal table ${countOfUf.get(uf)} (${SEM_MALHA[uf] ?? 0} known without a mesh)`);
  }
  const uses = new Map<number, number>();
  for (const g of geometries) for (const i of arcsOf(g)) uses.set(i, (uses.get(i) ?? 0) + 1);

  const arcs = decodeArcs(topology);
  const lines = [...uses].filter(([, n]) => n >= 2).map(([i]) => arcs[i]).filter((l) => l.length >= 2);
  totalPoints += lines.reduce((sum, l) => sum + l.length, 0);
  features.push({ type: "Feature", properties: { uf }, geometry: { type: "MultiLineString", coordinates: lines } });
  console.log(`${uf}: ${geometries.length} municípios, ${lines.length} divisas`);
}

const json = JSON.stringify({ type: "FeatureCollection", features });
await writeFile(OUTPUT_PATH, `${json}\n`);
console.log(`${path.relative(ROOT, OUTPUT_PATH)}: ${totalPoints} pontos, ${(json.length / 1024).toFixed(0)} KB (qualidade ${QUALITY})`);

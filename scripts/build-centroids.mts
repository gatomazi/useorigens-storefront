// Builds data/geo/centroides.json: for every Brazilian municipality, the area-weighted centroid and the "equivalent radius" of its
// territory, from the public IBGE municipal meshes (malhas v3). Run explicitly, never at request time or as part of `next build`;
// the site only reads the generated file (src/lib/geo/centroids.ts). Reproducible: same public endpoint, deterministic sort.
// Method, sizes and limits: docs/geo-centroides.md.
//
//   npx tsx scripts/build-centroids.mts                       # quality "intermediaria" (default, ~12 MB downloaded in total)
//   npx tsx scripts/build-centroids.mts --qualidade=minima    # ~3.5 MB, but see below
//
// Why "intermediaria" and not "minima": the minimal mesh simplifies small territories to a handful of vertices (Taboão da Serra, SP
// comes out as a 4-point quadrilateral of 0.6 km² instead of 20 km²; Cabedelo, PB, 3.9 km² instead of 32). The centroid barely
// notices (median error 0.2 km), but the RADIUS does, and the radius decides who wins near a border. Measured against the maximum
// quality in PB, SC and SP: area error p99 17-24% (worst case ~90%) with "minima", p99 ~2% (worst 12%) with "intermediaria".
//
// Output row: "<IBGE id>": [lat, lon, raioKm] with lat/lon in 4 decimals and the radius in 1 decimal.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { isAreaGeometry, measureGeometry } from "./centroid-geometry";

const ROOT = path.join(import.meta.dirname, "..");
const OUTPUT_PATH = path.join(ROOT, "data", "geo", "centroides.json");
const QUALITY = process.argv.find((a) => a.startsWith("--qualidade="))?.split("=")[1] ?? "intermediaria";
if (QUALITY !== "minima" && QUALITY !== "intermediaria" && QUALITY !== "maxima") throw new Error(`unknown quality "${QUALITY}"`);

/** IBGE numeric code of each state: the first two digits of every municipality id in it. */
const UF_CODES: Readonly<Record<string, string>> = {
  RO: "11", AC: "12", AM: "13", RR: "14", PA: "15", AP: "16", TO: "17", MA: "21", PI: "22", CE: "23", RN: "24", PB: "25", PE: "26", AL: "27", SE: "28",
  BA: "29", MG: "31", ES: "32", RJ: "33", SP: "35", PR: "41", SC: "42", RS: "43", MS: "50", MT: "51", GO: "52", DF: "53",
};
/**
 * Municipalities IBGE lists (localidades API) but serves in NO mesh (checked 2026-12-04): the three qualities return
 * 141 features for MT and /malhas/municipios/5101837 answers 500. We never invent a coordinate: they stay out of the table (a lookup
 * near them then answers with a neighbor) and the script keeps asking IBGE, so the day it publishes them they are measured with no
 * change here. Any OTHER id of the storefront regions without a centroid still aborts the run.
 */
const KNOWN_MESH_GAPS: Readonly<Record<string, string>> = {
  "5101837": "Boa Esperança do Norte/MT",
};
const PAUSE_MS = 600;
const ATTEMPTS = 4;

// Municipality ids the site needs: every Brazilian one (the lookup for a personalized print) and the three regions the storefront sells.
const brasil = JSON.parse(await readFile(path.join(ROOT, "data", "geo", "municipios-brasil.json"), "utf8")) as [string, string, string][];
const regioes = JSON.parse(await readFile(path.join(ROOT, "data", "geo", "municipios.json"), "utf8")) as [number, string, string, ...string[]][];
const wanted = new Map(brasil.map(([id, name, uf]) => [id, `${name}/${uf}`]));
const required = new Set(regioes.map(([id]) => String(id)));
for (const id of required) if (!wanted.has(id)) throw new Error(`municipios.json has id ${id}, which municipios-brasil.json does not: refresh both lists first`);

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

type MeshFeature = { properties?: { codarea?: unknown }; geometry?: unknown };

/** One state's municipal mesh, with a few short retries on network errors and 5xx/429. */
async function fetchMesh(ufCode: string): Promise<MeshFeature[]> {
  const url = `https://servicodados.ibge.gov.br/api/v3/malhas/estados/${ufCode}?intrarregiao=municipio&formato=application/vnd.geo+json&qualidade=${QUALITY}`;
  let lastError: unknown;
  for (let attempt = 1; attempt <= ATTEMPTS; attempt++) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(90_000) });
      if (!res.ok) {
        // A 4xx other than 429 is a wrong request, not a flaky network: do not retry it.
        if (res.status >= 400 && res.status < 500 && res.status !== 429) throw Object.assign(new Error(`IBGE responded ${res.status} for ${url}`), { fatal: true });
        throw new Error(`IBGE responded ${res.status}`);
      }
      const json = (await res.json()) as { type?: unknown; features?: unknown };
      if (json.type !== "FeatureCollection" || !Array.isArray(json.features) || json.features.length === 0) {
        throw Object.assign(new Error(`IBGE response for state ${ufCode} is not a non-empty FeatureCollection: the API shape may have changed`), { fatal: true });
      }
      return json.features as MeshFeature[];
    } catch (err) {
      if ((err as { fatal?: boolean }).fatal) throw err;
      lastError = err;
      console.warn(`state ${ufCode}: attempt ${attempt}/${ATTEMPTS} failed (${err instanceof Error ? err.message : err})`);
      if (attempt < ATTEMPTS) await sleep(1500 * attempt);
    }
  }
  throw new Error(`state ${ufCode}: gave up after ${ATTEMPTS} attempts (${lastError instanceof Error ? lastError.message : lastError})`);
}

const measured = new Map<string, [number, number, number]>();
const notMunicipalities: string[] = []; // mesh features the site has no municipality for (e.g. the lagoons Patos and Mirim)
let first = true;
for (const [uf, ufCode] of Object.entries(UF_CODES)) {
  if (!first) await sleep(PAUSE_MS); // be polite with a public API: 27 requests, spaced out
  first = false;
  const features = await fetchMesh(ufCode);
  let kept = 0;
  for (const feature of features) {
    const id = feature.properties?.codarea;
    if (typeof id !== "string" || !/^\d{7}$/.test(id)) throw new Error(`state ${uf}: feature without a 7-digit codarea (${JSON.stringify(id)})`);
    if (!id.startsWith(ufCode)) throw new Error(`state ${uf}: feature ${id} does not belong to the state requested`);
    if (!wanted.has(id)) {
      notMunicipalities.push(`${id} (${uf})`);
      continue;
    }
    if (!isAreaGeometry(feature.geometry)) throw new Error(`${wanted.get(id)} (${id}): geometry is not a Polygon/MultiPolygon`);
    const { lat, lon, radiusKm } = measureGeometry(feature.geometry);
    // Brazil, with margin (Ilha da Trindade is the farthest piece of it): a centroid outside is a bug, not data.
    if (!(lat > -34 && lat < 6 && lon > -75 && lon < -28)) throw new Error(`${wanted.get(id)} (${id}): centroid ${lat},${lon} is outside Brazil`);
    if (measured.has(id)) throw new Error(`${id} appears twice in the mesh`);
    measured.set(id, [Number(lat.toFixed(4)), Number(lon.toFixed(4)), Math.max(0.1, Number(radiusKm.toFixed(1)))]);
    kept++;
  }
  console.log(`${uf}: ${features.length} features, ${kept} municipalities`);
}

// Coverage: every municipality of the three regions MUST be there (the feature depends on it); a gap elsewhere is reported, not hidden.
const missingRequired = [...required].filter((id) => !measured.has(id) && !(id in KNOWN_MESH_GAPS)).map((id) => `${id} ${wanted.get(id)}`);
if (missingRequired.length > 0) throw new Error(`municipalities of the storefront regions without a centroid, refusing to write: ${missingRequired.join("; ")}`);
const missingOthers = [...wanted.keys()].filter((id) => !measured.has(id) && !(id in KNOWN_MESH_GAPS)).map((id) => `${id} ${wanted.get(id)}`);
if (missingOthers.length > 0) throw new Error(`municipalities without a centroid that are not a known mesh gap, refusing to write: ${missingOthers.join("; ")}`);
const knownGaps = Object.entries(KNOWN_MESH_GAPS).filter(([id]) => !measured.has(id)).map(([id, why]) => `${id} ${why}`);

// Never shrink silently: a partial IBGE response must not overwrite a good file.
try {
  const previous = JSON.parse(await readFile(OUTPUT_PATH, "utf8")) as { municipios: Record<string, unknown> };
  const before = Object.keys(previous.municipios).length;
  if (before - measured.size > before * 0.01) throw new Error(`municipality count dropped from ${before} to ${measured.size} (>1%): looks like a partial IBGE response, refusing to overwrite ${OUTPUT_PATH}`);
} catch (err) {
  if (err instanceof Error && "code" in err && (err as NodeJS.ErrnoException).code === "ENOENT") console.log(`no previous ${OUTPUT_PATH} to compare against (first run)`);
  else throw err;
}

const ids = [...measured.keys()].sort();
const fonte = `IBGE malhas v3 (qualidade=${QUALITY})`;
const geradoEm = new Date().toISOString().slice(0, 10);
// One municipality per line: a readable diff in git, for one byte each.
const body = ids.map((id) => `"${id}":${JSON.stringify(measured.get(id))}`).join(",\n");
await mkdir(path.dirname(OUTPUT_PATH), { recursive: true });
await writeFile(OUTPUT_PATH, `{"v":1,"fonte":${JSON.stringify(fonte)},"geradoEm":"${geradoEm}","municipios":{\n${body}\n}}\n`);
console.log(`centroides written: ${ids.length} municipalities (${fonte}, ${geradoEm})`);
if (notMunicipalities.length) console.log(`mesh features without a municipality in municipios-brasil.json (skipped): ${notMunicipalities.join(", ")}`);
if (knownGaps.length) console.warn(`WITHOUT centroid (IBGE serves no mesh for it, see KNOWN_MESH_GAPS): ${knownGaps.join("; ")}`);

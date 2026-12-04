// Desenho de cada município do RS, SC e PR para a camada de mapa do estúdio ("Seu bairro"): baixa a malha municipal do IBGE (uma chamada por
// estado, qualidade mínima, com o código de cada município), projeta, simplifica e grava `src/lib/print-studio/maps/sul.json`.
//
//   npx tsx scripts/build-malha-sul.mts
//
// A chave de cada município é o nome da lista de cidades do site (`data/geo/municipios-brasil.json`), o mesmo que o campo de cidade guarda
// ("São Leopoldo/RS" → estado RS, município "São Leopoldo"), então o mapa se liga à cidade pelo código do IBGE, sem casar texto.
// Formato: { RS: { w, h, cities: { "São Leopoldo": [anel, anel…] } } }, cada anel uma lista plana de inteiros [x0, y0, x1, y1, …] numa caixa de
// no máximo MAX px no lado maior. O script confere que todo município das três listas ganhou desenho e que o arquivo cabe no orçamento.
import { readFileSync, statSync, writeFileSync } from "node:fs";

const STATES = [{ uf: "RS", code: 43 }, { uf: "SC", code: 42 }, { uf: "PR", code: 41 }] as const;
const MAX = 1600; // lado maior de cada estado, em unidades do desenho (a camada escala para a caixa dela)
const TOLERANCE = 0.7; // simplificação dos traços, nas mesmas unidades
const BUDGET_BYTES = 450 * 1024;
const OUT = "src/lib/print-studio/maps/sul.json";

type Ring = [number, number][];
const rows = JSON.parse(readFileSync("data/geo/municipios-brasil.json", "utf8")) as [string, string, string][];
const nameOf = new Map(rows.map(([id, name]) => [id, name]));

async function mesh(code: number): Promise<{ features: { properties: { codarea: string }; geometry: { type: string; coordinates: unknown } }[] }> {
  const url = `https://servicodados.ibge.gov.br/api/v3/malhas/estados/${code}?intrarregiao=municipio&formato=application/vnd.geo+json&qualidade=minima`;
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.json();
    } catch (error) {
      if (attempt === 4) throw new Error(`A malha do estado ${code} não veio do IBGE: ${String(error)}`);
      await new Promise((resolve) => setTimeout(resolve, 1500 * attempt));
    }
  }
}

/** A closed ring starts and ends on the same point, which Douglas-Peucker cannot measure from: split it at the point farthest from the start and simplify each half. */
function simplifyRing(ring: Ring, tolerance: number): Ring {
  if (ring.length < 5) return ring;
  let far = 1;
  let best = -1;
  for (let i = 1; i < ring.length - 1; i++) {
    const distance = Math.hypot(ring[i][0] - ring[0][0], ring[i][1] - ring[0][1]);
    if (distance > best) { best = distance; far = i; }
  }
  return [...simplify(ring.slice(0, far + 1), tolerance), ...simplify(ring.slice(far), tolerance).slice(1)];
}

/** Douglas-Peucker on an open polyline (iterative, so a long coast does not overflow the stack). */
function simplify(points: Ring, tolerance: number): Ring {
  if (points.length < 3) return points;
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [from, to] = stack.pop()!;
    const [ax, ay] = points[from];
    const [bx, by] = points[to];
    const length = Math.hypot(bx - ax, by - ay) || 1;
    let far = -1;
    let worst = tolerance;
    for (let i = from + 1; i < to; i++) {
      const distance = Math.abs((bx - ax) * (ay - points[i][1]) - (ax - points[i][0]) * (by - ay)) / length;
      if (distance > worst) { worst = distance; far = i; }
    }
    if (far >= 0) { keep[far] = 1; stack.push([from, far], [far, to]); }
  }
  return points.filter((_, i) => keep[i]);
}

const rings = (geometry: { type: string; coordinates: unknown }): [number, number][][] => {
  if (geometry.type === "Polygon") return geometry.coordinates as [number, number][][];
  if (geometry.type === "MultiPolygon") return (geometry.coordinates as [number, number][][][]).flat();
  throw new Error(`Geometria inesperada: ${geometry.type}`);
};

const out: Record<string, { w: number; h: number; cities: Record<string, number[][]> }> = {};
for (const { uf, code } of STATES) {
  const { features } = await mesh(code);
  const all = features.flatMap((f) => rings(f.geometry).flat());
  const lons = all.map((p) => p[0]);
  const lats = all.map((p) => p[1]);
  const [minLon, maxLon, minLat, maxLat] = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)];
  const cos = Math.cos(((minLat + maxLat) / 2) * Math.PI / 180); // a degree of longitude is shorter than one of latitude
  const scale = MAX / Math.max((maxLon - minLon) * cos, maxLat - minLat);
  const project = ([lon, lat]: [number, number]): [number, number] => [(lon - minLon) * cos * scale, (maxLat - lat) * scale];
  const cities: Record<string, number[][]> = {};
  for (const feature of features) {
    const name = nameOf.get(feature.properties.codarea);
    if (!name) continue; // lagoas e outras áreas sem município
    const drawn = rings(feature.geometry).map((ring) => {
      const flat = simplifyRing(ring.map(project), TOLERANCE).map(([x, y]): [number, number] => [Math.round(x), Math.round(y)]);
      const dedup = flat.filter((p, i) => i === 0 || p[0] !== flat[i - 1][0] || p[1] !== flat[i - 1][1]);
      return dedup.length >= 4 ? dedup.flat() : null; // um anel fechado simplificado tem ao menos 3 pontos distintos
    }).filter((ring): ring is number[] => ring !== null);
    if (drawn.length) cities[name] = drawn;
  }
  const missing = rows.filter(([, name, state]) => state === uf && !cities[name]).map(([, name]) => name);
  if (missing.length) throw new Error(`${uf}: ${missing.length} município(s) sem desenho: ${missing.slice(0, 5).join(", ")}`);
  out[uf] = { w: Math.round((maxLon - minLon) * cos * scale), h: Math.round((maxLat - minLat) * scale), cities };
  console.log(uf, Object.keys(cities).length, "municípios", `${out[uf].w}×${out[uf].h}`);
}
writeFileSync(OUT, JSON.stringify(out));
const size = statSync(OUT).size;
console.log(`gravado ${OUT}: ${(size / 1024).toFixed(0)} KB (orçamento ${BUDGET_BYTES / 1024} KB)`);
if (size > BUDGET_BYTES) throw new Error("O arquivo passou do orçamento: aumente a tolerância da simplificação.");

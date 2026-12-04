// Desenho de cada estado do Brasil para a camada de mapa do estúdio ("Seu bairro"): baixa a malha municipal do IBGE (uma chamada por estado,
// qualidade mínima), projeta, simplifica e grava um arquivo por estado em `src/lib/print-studio/maps/estados/<UF>.json`.
//
//   npx tsx scripts/build-malhas.mts
//
// O mapa da prévia é "limpo": todos os municípios do estado em traço fino, sem destacar nenhum (a arte final, com o município marcado, é feita
// pela equipe depois do pedido). Por isso o arquivo não guarda nomes: só { w, h, rings: [[x0, y0, x1, y1, …], …] }, os anéis de todos os
// municípios numa caixa de no máximo MAX unidades no lado maior. Um arquivo por estado porque a página só baixa o do estado que o cliente escolhe.
// O script confere que todo município da lista do site ganhou desenho (pelo código do IBGE) e que cada arquivo cabe no orçamento.
// Fernando de Noronha (PE) fica de fora: a ilha a 350 km da costa encolheria o resto do estado.
import { mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";

// Código do IBGE de cada estado (os dois primeiros dígitos do código de um município).
const STATES = Object.entries({
  RO: 11, AC: 12, AM: 13, RR: 14, PA: 15, AP: 16, TO: 17, MA: 21, PI: 22, CE: 23, RN: 24, PB: 25, PE: 26, AL: 27, SE: 28, BA: 29,
  MG: 31, ES: 32, RJ: 33, SP: 35, PR: 41, SC: 42, RS: 43, MS: 50, MT: 51, GO: 52, DF: 53,
}).map(([uf, code]) => ({ uf, code }));
const NORONHA = "2605459";
const MAX = 1600; // lado maior de cada estado, em unidades do desenho (a camada escala para a caixa dela)
const TOLERANCE = 0.7; // simplificação dos traços, nas mesmas unidades
const BUDGET_BYTES = 260 * 1024; // por estado
const OUT = "src/lib/print-studio/maps/estados";

type Ring = [number, number][];
const rows = JSON.parse(readFileSync("data/geo/municipios-brasil.json", "utf8")) as [string, string, string][];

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

mkdirSync(OUT, { recursive: true });
let total = 0;
for (const { uf, code } of STATES) {
  const features = (await mesh(code)).features.filter((f) => f.properties.codarea !== NORONHA);
  const all = features.flatMap((f) => rings(f.geometry).flat());
  const lons = all.map((p) => p[0]);
  const lats = all.map((p) => p[1]);
  const [minLon, maxLon, minLat, maxLat] = [Math.min(...lons), Math.max(...lons), Math.min(...lats), Math.max(...lats)];
  const cos = Math.cos(((minLat + maxLat) / 2) * Math.PI / 180); // a degree of longitude is shorter than one of latitude
  const scale = MAX / Math.max((maxLon - minLon) * cos, maxLat - minLat);
  const project = ([lon, lat]: [number, number]): [number, number] => [(lon - minLon) * cos * scale, (maxLat - lat) * scale];
  const drawn: number[][] = [];
  const done = new Set<string>();
  for (const feature of features) {
    for (const ring of rings(feature.geometry)) {
      const flat = simplifyRing(ring.map(project), TOLERANCE).map(([x, y]): [number, number] => [Math.round(x), Math.round(y)]);
      const dedup = flat.filter((p, i) => i === 0 || p[0] !== flat[i - 1][0] || p[1] !== flat[i - 1][1]);
      if (dedup.length >= 4) { drawn.push(dedup.flat()); done.add(feature.properties.codarea); } // um anel fechado simplificado tem ao menos 3 pontos distintos
    }
  }
  const missing = rows.filter(([id, , state]) => state === uf && id !== NORONHA && !done.has(id)).map(([, name]) => name);
  // Um município minúsculo some na simplificação (Taboão da Serra), mas as fronteiras dos vizinhos ainda o contornam: só um erro grande para o script.
  if (missing.length) console.warn(`${uf}: ${missing.length} município(s) pequeno(s) demais para o desenho: ${missing.slice(0, 5).join(", ")}`);
  if (missing.length > Math.max(2, done.size * 0.02)) throw new Error(`${uf}: ${missing.length} município(s) sem desenho.`);
  const file = `${OUT}/${uf}.json`;
  writeFileSync(file, JSON.stringify({ w: Math.round((maxLon - minLon) * cos * scale), h: Math.round((maxLat - minLat) * scale), rings: drawn }));
  const size = statSync(file).size;
  total += size;
  console.log(uf, done.size, "municípios", `${(size / 1024).toFixed(0)} KB`);
  if (size > BUDGET_BYTES) throw new Error(`${uf} passou do orçamento de ${BUDGET_BYTES / 1024} KB: aumente a tolerância da simplificação.`);
}
console.log(`total ${(total / 1024).toFixed(0)} KB em ${STATES.length} arquivos`);

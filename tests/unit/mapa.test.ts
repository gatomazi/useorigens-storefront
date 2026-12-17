import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { CAMADAS_TOCAVEIS, camadas, paletaDoMapa, zoomDeRepouso } from "@/components/mapa/estilo";
import type { CentroidTable } from "@/lib/geo/centroids";
import { REGION_SLUGS, REGIONS, type RegionSlug } from "@/lib/geo/regions";
import { buscar, indexar } from "@/lib/mapa/busca";
import { lugaresSemPonto, pontosDoMapa, type MapaLugar, type MapaPonto, type MapaSemPonto } from "@/lib/mapa/pontos";
import { regiaoDaUf, ufsDasRegioes } from "@/lib/mapa/regioes";
import { REGION_THEME } from "@/lib/theme/region-theme";

const ROOT = path.join(import.meta.dirname, "..", "..");
const read = (...parts: string[]) => readFileSync(path.join(ROOT, ...parts), "utf8");
// Read from disk (not `import`) on purpose: TypeScript would infer a type with 5,570 properties from a JSON import.
const table = JSON.parse(read("data", "geo", "centroides.json")) as CentroidTable;
const regionRows = JSON.parse(read("data", "geo", "municipios.json")) as [number, string, string, ...string[]][];

const lugar = (id: string, name: string, uf: string, slug: string): MapaLugar => ({ id, name, uf, slug });

describe("pontosDoMapa", () => {
  const centroids = { "1": [-10, -50, 5], "2": [-20, -40, 8] } as const;

  test("places a city by its centroid and keeps its design count", () => {
    const [p] = pontosDoMapa([lugar("1", "Alfa", "RS", "alfa")], centroids, () => 8);
    expect(p).toEqual({ n: "Alfa", u: "RS", s: "alfa", la: -10, lo: -50, m: 8 });
  });

  test("leaves out a place without a centroid and one without designs, never guessing a position", () => {
    const out = pontosDoMapa([lugar("1", "Alfa", "RS", "alfa"), lugar("9", "Sem centroide", "RS", "sem"), lugar("2", "Sem modelo", "SC", "vazio")], centroids, (id) => (id === "2" ? 0 : 8));
    expect(out.map((p) => p.s)).toEqual(["alfa"]);
  });

  test("is sorted by state, then name (pt-BR), so the cached answer is stable", () => {
    const places = [lugar("2", "Zeta", "SC", "zeta"), lugar("1", "Árvore", "SC", "arvore"), lugar("1", "Beta", "RS", "beta")];
    expect(pontosDoMapa(places, centroids, () => 1).map((p) => `${p.u}:${p.s}`)).toEqual(["RS:beta", "SC:arvore", "SC:zeta"]);
  });

  test("marks the curated showcase with its position, and only that", () => {
    const featured = new Map([["SC:zeta", 2]]);
    const out = pontosDoMapa([lugar("2", "Zeta", "SC", "zeta"), lugar("1", "Beta", "RS", "beta")], centroids, () => 1, featured);
    expect(out.find((p) => p.s === "zeta")?.d).toBe(2);
    expect(out.find((p) => p.s === "beta")).not.toHaveProperty("d");
  });
});

describe("lugaresSemPonto (the places with designs that the map has no dot for)", () => {
  const centroids = { "1": [-10, -50, 5] } as const;

  test("lists exactly what pontosDoMapa leaves out for lack of a centroid, with its design count and no position", () => {
    const places = [lugar("1", "Com ponto", "GO", "com-ponto"), lugar("9", "Taguatinga", "DF", "taguatinga"), lugar("8", "Ceilândia", "DF", "ceilandia"), lugar("7", "Sem modelo", "DF", "vazio")];
    const designs = (id: string) => (id === "7" ? 0 : id === "8" ? 3 : 2);
    expect(lugaresSemPonto(places, centroids, designs)).toEqual([
      { n: "Ceilândia", u: "DF", s: "ceilandia", m: 3 },
      { n: "Taguatinga", u: "DF", s: "taguatinga", m: 2 },
    ]);
    // Between the two lists every place with designs appears once: nothing is lost, nothing twice.
    const naMapa = pontosDoMapa(places, centroids, designs).map((p) => p.s);
    expect([...naMapa, ...lugaresSemPonto(places, centroids, designs).map((p) => p.s)].sort()).toEqual(["ceilandia", "com-ponto", "taguatinga"]);
  });

  test("is sorted by state, then name (pt-BR), so the cached answer is stable", () => {
    const places = [lugar("9", "Sobradinho", "DF", "sobradinho"), lugar("8", "Águas Claras", "DF", "aguas-claras"), lugar("7", "Boa Esperança do Norte", "MT", "boa-esperanca-do-norte")];
    expect(lugaresSemPonto(places, centroids, () => 3).map((p) => p.s)).toEqual(["aguas-claras", "sobradinho", "boa-esperanca-do-norte"]);
  });
});

describe("the join key against the real data", () => {
  const semCentroide = (region: RegionSlug) =>
    regionRows
      .filter(([, , uf]) => REGIONS[region].ufs.includes(uf))
      .filter(([id]) => !table.municipios[String(id)])
      .map(([, name, uf]) => `${name}/${uf}`);

  test("every municipality of the Sul and of the Norte (the catalog's ids) has a centroid, so no covered city drops off the map", () => {
    expect(regionRows.filter(([, , uf]) => REGIONS.sul.ufs.includes(uf)).length).toBeGreaterThan(1100);
    expect(regionRows.filter(([, , uf]) => REGIONS.norte.ufs.includes(uf)).length).toBeGreaterThan(400);
    expect(semCentroide("sul")).toEqual([]);
    expect(semCentroide("norte")).toEqual([]);
  });

  test("the Centro-Oeste has ONE known gap: Boa Esperança do Norte (created in 2025, not in the IBGE mesh yet); the Federal District's administrative regions have no centroid either", () => {
    // If this fails because the centroid table gained the municipality, the gap is closed: drop it from here and from SEM_MALHA in scripts/build-mapa-divisas.mts.
    expect(semCentroide("centro-oeste")).toEqual(["Boa Esperança do Norte/MT"]);
  });
});

describe("the region of a state (src/lib/mapa/regioes.ts)", () => {
  test("every state of every region is on the map's state table, and belongs to the one region", () => {
    const tabela = new Set((JSON.parse(read("data", "geo", "mapa-ufs.json")) as { features: { properties: { uf: string } }[] }).features.map((f) => f.properties.uf));
    for (const r of REGION_SLUGS) {
      for (const uf of REGIONS[r].ufs) {
        expect(tabela.has(uf)).toBe(true);
        expect(regiaoDaUf(uf)).toBe(r);
      }
    }
  });

  test("a state the store does not cover (Bahia) has no region, and the states of several regions come in the order given", () => {
    expect(regiaoDaUf("BA")).toBeUndefined();
    expect(ufsDasRegioes(["sul", "centro-oeste"])).toEqual(["PR", "SC", "RS", "DF", "GO", "MS", "MT"]);
    expect(ufsDasRegioes([])).toEqual([]);
  });
});

describe("data/geo/mapa-ufs.json", () => {
  const fc = JSON.parse(read("data", "geo", "mapa-ufs.json")) as {
    features: { properties: { uf: string; nome: string; label: [number, number]; bbox: [number, number, number, number] }; geometry: { type: string } }[];
  };

  test("has the 27 states, once each, with a name", () => {
    const ufs = fc.features.map((f) => f.properties.uf);
    expect(new Set(ufs).size).toBe(27);
    expect(fc.features.every((f) => f.properties.nome.length > 2)).toBe(true);
    expect(fc.features.find((f) => f.properties.uf === "RS")?.properties.nome).toBe("Rio Grande do Sul");
  });

  test("every label point lies inside its own box and the boxes are in Brazil", () => {
    for (const { properties: p } of fc.features) {
      const [w, s, e, n] = p.bbox;
      expect(p.label[0], p.uf).toBeGreaterThanOrEqual(w);
      expect(p.label[0], p.uf).toBeLessThanOrEqual(e);
      expect(p.label[1], p.uf).toBeGreaterThanOrEqual(s);
      expect(p.label[1], p.uf).toBeLessThanOrEqual(n);
      expect(w).toBeGreaterThan(-75);
      expect(e).toBeLessThan(-32);
    }
  });

  test("is made of areas", () => {
    expect(fc.features.every((f) => f.geometry.type === "Polygon" || f.geometry.type === "MultiPolygon")).toBe(true);
  });
});

describe("the vendored MapLibre worker", () => {
  test("is the same version as the maplibre-gl package (main bundle and worker must match)", () => {
    const installed = (JSON.parse(read("node_modules", "maplibre-gl", "package.json")) as { version: string }).version;
    const worker = read("public", "mapa", "maplibre-gl-worker.mjs");
    expect(worker.slice(0, 400)).toContain(`/v${installed}/LICENSE.txt`);
  });
});

describe("buscar (the map's city search)", () => {
  const ponto = (n: string, u: string, d?: number): MapaPonto => ({ n, u, s: n.toLowerCase().replace(/\s+/g, "-"), la: 0, lo: 0, m: 6, ...(d ? { d } : {}) });
  const cidades = [
    ponto("Arroio Grande", "RS"),
    ponto("Gramado", "RS", 2),
    ponto("Gramado Xavier", "RS"),
    ponto("Grandes Rios", "PR"),
    ponto("São Leopoldo", "RS"),
    ponto("Santa Maria", "RS"),
    ponto("Santa Maria", "SC"),
    ponto("Porto Alegre", "RS", 1),
    ponto("Porto União", "SC"),
  ];
  const indice = indexar(cidades);
  const nomes = (texto: string, max?: number) => buscar(indice, texto, max).map((p) => `${p.n}/${p.u}`);

  test("ignores accents and case, so what people type without them still finds the city", () => {
    expect(nomes("sao leopoldo")).toEqual(["São Leopoldo/RS"]);
    expect(nomes("SÃO")).toEqual(["São Leopoldo/RS"]);
  });

  test("the start of the name comes before a match in the middle of it", () => {
    expect(nomes("gra")).toEqual(["Gramado/RS", "Gramado Xavier/RS", "Grandes Rios/PR", "Arroio Grande/RS"]);
  });

  test("a later word counts as a start ('alegre'), and the state's initials tell apart cities that share a name", () => {
    expect(nomes("alegre")).toEqual(["Porto Alegre/RS"]);
    expect(nomes("santa maria sc")).toEqual(["Santa Maria/SC"]);
    expect(nomes("santa maria")).toEqual(["Santa Maria/RS", "Santa Maria/SC"]);
  });

  test("the showcase wins a tie (Porto Alegre, position 1, before Porto União), and the list is capped", () => {
    expect(nomes("porto")).toEqual(["Porto Alegre/RS", "Porto União/SC"]);
    expect(nomes("a", 3)).toHaveLength(3);
  });

  test("finds the places that have no dot (a Federal District administrative region) next to the cities, by the same rules", () => {
    const semPonto: MapaSemPonto[] = [
      { n: "Taguatinga", u: "DF", s: "taguatinga", m: 3 },
      { n: "Santa Maria", u: "DF", s: "santa-maria", m: 3 },
    ];
    const todos = indexar<MapaPonto | MapaSemPonto>([...cidades, ...semPonto]);
    const achar = (texto: string) => buscar(todos, texto).map((p) => `${p.n}/${p.u}`);
    expect(achar("taguatinga")).toEqual(["Taguatinga/DF"]);
    expect(achar("TAGUATINGA")).toEqual(["Taguatinga/DF"]);
    // The state's initials tell the DF's Santa Maria from the other two, and "df" lists the DF's places.
    expect(achar("santa maria")).toEqual(["Santa Maria/DF", "Santa Maria/RS", "Santa Maria/SC"]);
    expect(achar("santa maria df")).toEqual(["Santa Maria/DF"]);
    expect(achar("df")).toEqual(["Santa Maria/DF", "Taguatinga/DF"]);
  });

  test("an empty or blank query finds nothing, and so does a name that is not there", () => {
    expect(nomes("")).toEqual([]);
    expect(nomes("   ")).toEqual([]);
    expect(nomes("xyzzy")).toEqual([]);
  });
});

describe.each([
  { region: "sul" as const, minimo: 2500 },
  { region: "norte" as const, minimo: 1000 },
  { region: "centro-oeste" as const, minimo: 1000 },
])("data/geo/mapa-divisas-$region.json", ({ region, minimo }) => {
  type Divisas = { features: { properties: { uf: string }; geometry: { type: string; coordinates: number[][][] } }[] };
  const divisas = JSON.parse(read("data", "geo", `mapa-divisas-${region}.json`)) as Divisas;
  const ufs = JSON.parse(read("data", "geo", "mapa-ufs.json")) as { features: { properties: { uf: string; bbox: [number, number, number, number] } }[] };

  test("has one set of borders per state of the region, as lines (never areas: every border exactly once)", () => {
    expect(divisas.features.map((f) => f.properties.uf)).toEqual(REGIONS[region].ufs);
    expect(divisas.features.every((f) => f.geometry.type === "MultiLineString")).toBe(true);
  });

  test("has about as many borders as the municipalities need, and every vertex lies inside its state's box", () => {
    // The municipalities of a region share roughly 2.7 borders each (Sul 3,273; Norte 1,115; Centro-Oeste 1,249 at the time of writing): a drop under
    // the floor would be a broken build. The Federal District is ONE municipality: it has no border inside it, an empty set and not an error.
    const linhas = divisas.features.reduce((n, f) => n + f.geometry.coordinates.length, 0);
    expect(linhas).toBeGreaterThan(minimo);
    const margem = 0.05;
    for (const f of divisas.features) {
      const [w, s, e, n] = ufs.features.find((u) => u.properties.uf === f.properties.uf)!.properties.bbox;
      if (f.properties.uf !== "DF") expect(f.geometry.coordinates.length).toBeGreaterThan(0);
      for (const linha of f.geometry.coordinates) {
        expect(linha.length).toBeGreaterThanOrEqual(2);
        for (const [lon, lat] of linha) {
          expect(lon).toBeGreaterThanOrEqual(w - margem);
          expect(lon).toBeLessThanOrEqual(e + margem);
          expect(lat).toBeGreaterThanOrEqual(s - margem);
          expect(lat).toBeLessThanOrEqual(n + margem);
        }
      }
    }
  });
});

describe("paletaDoMapa", () => {
  const paleta = paletaDoMapa();

  test("takes every region's own colours from the theme (no second copy of a hex in the map)", () => {
    for (const r of REGION_SLUGS) {
      expect(paleta.regioes[r].primaria).toBe(REGION_THEME[r].primary);
      expect(paleta.regioes[r].destaque).toBe(REGION_THEME[r].accent);
      for (const cor of Object.values(paleta.regioes[r])) expect(cor).toMatch(/^#[0-9a-f]{6}$/);
    }
    for (const cor of [paleta.chao, paleta.terra, paleta.foraTerra, paleta.foraLinha, paleta.foraTexto]) expect(cor).toMatch(/^#[0-9a-f]{6}$/);
  });

  test("a map of the Sul alone keeps the Sul's own warm ground (236 228 212), as before the other regions joined", () => {
    expect(paletaDoMapa(["sul"]).chao).toBe("#ece4d4");
  });

  test("the three regions are told apart, and the ground is the blend of their warm washes (between the lightest and the darkest), not a grey", () => {
    expect(new Set(REGION_SLUGS.map((r) => paleta.regioes[r].primaria)).size).toBe(3);
    const canais = (hex: string) => [1, 3, 5].map((i) => Number.parseInt(hex.slice(i, i + 2), 16));
    const washes = REGION_SLUGS.map((r) => REGION_THEME[r].heroWash.split(" ").map(Number));
    canais(paleta.chao).forEach((valor, i) => {
      expect(valor).toBeGreaterThanOrEqual(Math.min(...washes.map((w) => w[i])));
      expect(valor).toBeLessThanOrEqual(Math.max(...washes.map((w) => w[i])));
    });
    const [r, g, b] = canais(paleta.chao);
    expect(r).toBeGreaterThan(g);
    expect(g).toBeGreaterThan(b);
  });
});

describe("the layers of the map (estilo.ts)", () => {
  const lista = camadas(paletaDoMapa());
  /** Every expression of a layer's paint, as text. */
  const pinturas = lista.flatMap((l) => Object.entries(("paint" in l ? l.paint : undefined) ?? {}).map(([nome, v]) => ({ id: l.id, nome, texto: JSON.stringify(v) })));

  test("has a set of layers per region, with unique ids, and every tappable layer exists", () => {
    const ids = lista.map((l) => l.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const r of REGION_SLUGS) for (const base of ["uf-com", "divisas", "uf-linha-com", "uf-selecao", "agrupamento", "cidade"]) expect(ids).toContain(`${base}-${r}`);
    for (const id of CAMADAS_TOCAVEIS) expect(ids).toContain(id);
    // The labels of the states with designs change with the zoom (initials, then initials + count) and the tiny state has its own, later one.
    for (const id of ["uf-rotulo-sigla", "uf-rotulo-com", "uf-rotulo-pequeno"]) expect(ids).toContain(id);
  });

  test("no colour depends on the zoom AND on a property: MapLibre would blend it at whole zoom levels and the fade to paper would no longer be short", () => {
    const misturadas = pinturas.filter((p) => p.texto.includes('"zoom"') && p.texto.includes('"get"')).map((p) => `${p.id}.${p.nome}`);
    expect(misturadas).toEqual([]);
  });
});

describe("zoomDeRepouso (where a tapped state may be framed)", () => {
  test("never farther than the cities show, never inside the band where the state is half faded to paper", () => {
    expect(zoomDeRepouso(3.76)).toBe(4.9); // Amazonas on a phone: held where the cities exist
    expect(zoomDeRepouso(4.8)).toBe(4.9); // inside the label → cities swap
    expect(zoomDeRepouso(5.68)).toBe(5.55); // the nearer side of the fade is the one before it: the whole state stays in view
    expect(zoomDeRepouso(5.95)).toBe(6);
  });

  test("leaves every other zoom as it is (the Sul's resting views were tuned and do not move)", () => {
    for (const z of [4.93, 5.46, 5.55, 6, 6.16, 6.59, 6.86, 9.35]) expect(zoomDeRepouso(z)).toBe(z);
  });
});

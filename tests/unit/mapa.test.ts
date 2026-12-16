import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import { paletaDaRegiao } from "@/components/mapa/estilo";
import type { CentroidTable } from "@/lib/geo/centroids";
import { buscar, indexar } from "@/lib/mapa/busca";
import { pontosDoMapa, type MapaLugar, type MapaPonto } from "@/lib/mapa/pontos";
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

describe("the join key against the real data", () => {
  test("every municipality of the Sul (the catalog's ids) has a centroid, so no covered city drops off the map", () => {
    const sul = regionRows.filter(([, , uf]) => ["PR", "SC", "RS"].includes(uf));
    expect(sul.length).toBeGreaterThan(1100);
    const missing = sul.filter(([id]) => !table.municipios[String(id)]).map(([, name, uf]) => `${name}/${uf}`);
    expect(missing).toEqual([]);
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
  const indice = indexar([
    ponto("Arroio Grande", "RS"),
    ponto("Gramado", "RS", 2),
    ponto("Gramado Xavier", "RS"),
    ponto("Grandes Rios", "PR"),
    ponto("São Leopoldo", "RS"),
    ponto("Santa Maria", "RS"),
    ponto("Santa Maria", "SC"),
    ponto("Porto Alegre", "RS", 1),
    ponto("Porto União", "SC"),
  ]);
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

  test("an empty or blank query finds nothing, and so does a name that is not there", () => {
    expect(nomes("")).toEqual([]);
    expect(nomes("   ")).toEqual([]);
    expect(nomes("xyzzy")).toEqual([]);
  });
});

describe("data/geo/mapa-divisas-sul.json", () => {
  type Divisas = { features: { properties: { uf: string }; geometry: { type: string; coordinates: number[][][] } }[] };
  const divisas = JSON.parse(read("data", "geo", "mapa-divisas-sul.json")) as Divisas;
  const ufs = JSON.parse(read("data", "geo", "mapa-ufs.json")) as { features: { properties: { uf: string; bbox: [number, number, number, number] } }[] };

  test("has one set of borders per state of the Sul, as lines (never areas: every border exactly once)", () => {
    expect(divisas.features.map((f) => f.properties.uf)).toEqual(["PR", "SC", "RS"]);
    expect(divisas.features.every((f) => f.geometry.type === "MultiLineString")).toBe(true);
  });

  test("has about as many borders as the municipalities need, and every vertex lies inside its state's box", () => {
    // 399 + 295 + 497 municipalities share roughly 2.7 borders each (3,273 at the time of writing): a drop under a thousand would be a broken build.
    const linhas = divisas.features.reduce((n, f) => n + f.geometry.coordinates.length, 0);
    expect(linhas).toBeGreaterThan(2500);
    const margem = 0.05;
    for (const f of divisas.features) {
      const [w, s, e, n] = ufs.features.find((u) => u.properties.uf === f.properties.uf)!.properties.bbox;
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

describe("paletaDaRegiao", () => {
  test("takes the region's own colours from the theme (no second copy of a hex in the map)", () => {
    const sul = paletaDaRegiao("sul");
    expect(sul.primaria).toBe(REGION_THEME.sul.primary);
    expect(sul.destaque).toBe(REGION_THEME.sul.accent);
    // The ground is the warm wash of the hero (236 228 212), not a grey.
    expect(sul.chao).toBe("#ece4d4");
    for (const cor of Object.values(sul)) expect(cor).toMatch(/^#[0-9a-f]{6}$/);
  });

  test("another region gets its own palette", () => {
    expect(paletaDaRegiao("norte").primaria).toBe(REGION_THEME.norte.primary);
    expect(paletaDaRegiao("norte").primaria).not.toBe(paletaDaRegiao("sul").primaria);
  });
});

import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";
import type { CentroidTable } from "@/lib/geo/centroids";
import { pontosDoMapa, type MapaLugar } from "@/lib/mapa/pontos";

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

import sharp from "sharp";
import { describe, expect, test } from "vitest";
import data from "@/lib/print-studio/maps/sul.json";
import municipios from "../../data/geo/municipios-brasil.json";
import { composeArtwork, fieldEdits, validateArtworkInput } from "@/lib/customization/artwork";
import { parseProject, type PrintProject } from "@/lib/print-studio/model";
import { paintProject, type RenderResources } from "@/lib/print-studio/renderer";
import { loadMaps, type MapData } from "@/lib/print-studio/maps";
import { renderProjectPng } from "@/lib/print-studio/render-server";

const templateId = "1792427199785-94f180a0-474a-4a75-9fae-1fbdd72f2aa8";
const maps = data as MapData;
// A 1×1 transparent PNG: the map layer's picture only gives its box the proportions (here 12:10).
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const base = (over: Record<string, unknown> = {}): PrintProject => parseProject(JSON.parse(JSON.stringify({
  version: 1, name: "Seu bairro", width: 4270, height: 4900, dpi: 300, background: null, reference: null, fonts: [],
  layers: [{ id: "mapa", kind: "image", name: "Mapa", x: 635, y: 500, visible: true, width: 3000, asset: { dataUrl: PNG, name: "mapa.png", width: 1, height: 1 },
    map: { slot: { field: "cidade", label: "Cidade", template: "{cidade}", textCase: "upper", maxLength: 60, example: "São Leopoldo/RS", input: "city" }, ink: "#f4efe6", highlight: "#c9a33a", stroke: 3, ...over } }],
})));

/** A canvas that only records what is drawn: the paths, and the fill and stroke colours at the moment each is painted. */
function recorder() {
  const calls = { moves: [] as [number, number][], lines: 0, fills: [] as string[], strokes: [] as { color: string; width: number }[] };
  const state: Record<string, unknown> = { fillStyle: "", strokeStyle: "", lineWidth: 0 };
  const context = new Proxy({
    scale() {}, fillRect() {}, save() {}, restore() {}, beginPath() {}, closePath() {},
    moveTo: (x: number, y: number) => calls.moves.push([x, y]), lineTo: () => { calls.lines++; },
    fill: () => calls.fills.push(String(state.fillStyle)), stroke: () => calls.strokes.push({ color: String(state.strokeStyle), width: Number(state.lineWidth) }),
  } as Record<string, unknown>, { get: (t, k) => (k in t ? t[k as string] : state[k as string]), set: (_, k, v) => ((state[k as string] = v), true) }) as unknown as CanvasRenderingContext2D;
  return { calls, canvas: { getContext: () => context, width: 0, height: 0 } as unknown as HTMLCanvasElement };
}
const draw = (project: PrintProject) => {
  const rec = recorder();
  paintProject(rec.canvas, project, { families: new Map(), images: new Map(), maps } as unknown as RenderResources, 4270);
  return rec.calls;
};
const withCity = (city: string) => { const b = base(); return composeArtwork(b, fieldEdits(b, { cidade: city })); };

describe("camada de mapa do estúdio", () => {
  test("a base abre com o mapa, e só aceita uma pergunta de cidade", () => {
    expect(base().layers[0]).toMatchObject({ kind: "image", map: { ink: "#f4efe6", highlight: "#c9a33a", stroke: 3 } });
    expect(() => base({ slot: { field: "cidade", label: "Cidade", template: "{cidade}", textCase: "upper", maxLength: 60, example: "x" } })).toThrow(/cidade/);
    expect(() => base({ highlight: "dourado" })).toThrow(/#RRGGBB/);
    expect(() => base({ stroke: 0 })).toThrow();
    expect(() => base({ city: "sem barra" })).toThrow(/cidade/);
  });

  test("a cidade escolhida vira a resposta do mapa; sem cidade ou fora das listas, o mapa fica sem cidade", () => {
    const b = base();
    expect(fieldEdits(b, { cidade: "São Leopoldo/RS" })[0]).toMatchObject({ id: "mapa", text: "São Leopoldo/RS" });
    expect(fieldEdits(b, { cidade: "lixo" })[0].text).toBe("");
    expect(withCity("São Leopoldo/RS").layers[0]).toMatchObject({ map: { city: "São Leopoldo/RS" } });
    expect(validateArtworkInput(b, templateId, { fields: { cidade: "São Leopoldo/RS" } }).ok).toBe(true);
  });

  test("desenha todos os municípios do estado e pinta só o escolhido, na cor de destaque", () => {
    const calls = draw(withCity("São Leopoldo/RS"));
    const rs = Object.values(maps.RS.cities).reduce((sum, rings) => sum + rings.length, 0);
    expect(calls.moves).toHaveLength(rs + maps.RS.cities["São Leopoldo"].length); // todos os anéis do RS e, de novo, os do município pintado
    expect(calls.fills).toEqual(["#c9a33a"]);
    expect(calls.strokes).toEqual([{ color: "#f4efe6", width: 3 }, { color: "#c9a33a", width: 6 }]);
  });

  test("o estado cabe na caixa e fica centrado nela", () => {
    const calls = draw(withCity("São Leopoldo/RS"));
    const xs = calls.moves.map(([x]) => x);
    const [left, top] = [635, 500];
    const box = { w: 3000, h: 3000 }; // o desenho do fixture é 1×1, então a caixa é quadrada
    const fit = Math.min(box.w / maps.RS.w, box.h / maps.RS.h);
    const x0 = left + (box.w - maps.RS.w * fit) / 2;
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(x0 - 1);
    expect(Math.max(...xs)).toBeLessThanOrEqual(x0 + maps.RS.w * fit + 1);
    expect(Math.min(...calls.moves.map(([, y]) => y))).toBeGreaterThanOrEqual(top - 1);
  });

  test("a base ainda sem resposta desenha a cidade de exemplo; uma resposta que não é cidade, ou um estado que o mapa não tem, não desenha nada", () => {
    const example = draw(base());
    expect(example.moves.length).toBeGreaterThan(0); // o estúdio e a miniatura do modelo mostram o mapa da cidade de exemplo
    expect(example.fills).toEqual(["#c9a33a"]);
    expect(draw(withCity("lixo")).moves).toHaveLength(0);
    expect(draw(withCity("São Paulo/SP")).moves).toHaveLength(0);
    expect(draw(withCity("Foz do Iguaçu/PR")).moves.length).toBeGreaterThan(0);
  });

  test("cada município do RS, SC e PR da lista de cidades tem desenho e o arquivo cabe no orçamento", async () => {
    for (const uf of ["RS", "SC", "PR"]) {
      const names = (municipios as [string, string, string][]).filter(([, , state]) => state === uf).map(([, name]) => name);
      expect(names.length).toBeGreaterThan(290);
      expect(names.filter((name) => !maps[uf].cities[name]), uf).toEqual([]);
      expect(Object.keys(maps[uf].cities)).toHaveLength(names.length);
    }
    expect(JSON.stringify(await loadMaps()).length).toBeLessThan(450 * 1024);
  });

  test("o servidor desenha o mesmo mapa: o município escolhido sai na cor de destaque", async () => {
    const png = await renderProjectPng(withCity("Florianópolis/SC"), 854);
    const { data: pixels, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
    let gold = 0;
    let cream = 0;
    for (let i = 0; i < pixels.length; i += info.channels) {
      if (pixels[i + 3] < 200) continue;
      if (Math.abs(pixels[i] - 0xc9) < 6 && Math.abs(pixels[i + 1] - 0xa3) < 6 && Math.abs(pixels[i + 2] - 0x3a) < 6) gold++;
      if (Math.abs(pixels[i] - 0xf4) < 6 && Math.abs(pixels[i + 1] - 0xef) < 6 && Math.abs(pixels[i + 2] - 0xe6) < 6) cream++;
    }
    expect(gold).toBeGreaterThan(30);
    expect(cream).toBeGreaterThan(gold);
  });
});

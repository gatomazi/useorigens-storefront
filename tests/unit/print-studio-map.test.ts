import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { describe, expect, test } from "vitest";
import municipios from "../../data/geo/municipios-brasil.json";
import { BRAZIL_UFS } from "@/lib/geo/brazil-cities";
import { composeArtwork, fieldEdits, stateKey, validateArtworkInput } from "@/lib/customization/artwork";
import { parseProject, type PrintProject } from "@/lib/print-studio/model";
import { mapStates, paintProject, type RenderResources } from "@/lib/print-studio/renderer";
import { loadMaps } from "@/lib/print-studio/maps";
import { renderProjectPng } from "@/lib/print-studio/render-server";

const templateId = "1792427199785-94f180a0-474a-4a75-9fae-1fbdd72f2aa8";
// A 1×1 transparent PNG: the map layer's picture only gives its box the proportions (here 1:1).
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
const base = (over: Record<string, unknown> = {}): PrintProject => parseProject(JSON.parse(JSON.stringify({
  version: 1, name: "Seu bairro", width: 4270, height: 4900, dpi: 300, background: null, reference: null, fonts: [],
  layers: [{ id: "mapa", kind: "image", name: "Mapa", x: 635, y: 500, visible: true, width: 3000, asset: { dataUrl: PNG, name: "mapa.png", width: 1, height: 1 },
    map: { slot: { field: "cidade", label: "Cidade", template: "{cidade}", textCase: "upper", maxLength: 60, example: "São Leopoldo/RS", input: "city" }, ink: "#f4efe6", stroke: 3, ...over } }],
})));

/** A canvas that only records what is drawn: the paths and the fill and stroke colours at the moment each is painted. */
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
const draw = async (project: PrintProject) => {
  const rec = recorder();
  paintProject(rec.canvas, project, { families: new Map(), images: new Map(), maps: await loadMaps(mapStates(project)) } as unknown as RenderResources, 4270);
  return rec.calls;
};
const answered = (answers: Record<string, string>) => { const b = base(); return composeArtwork(b, fieldEdits(b, answers)); };
const withCity = (city: string) => answered({ cidade: city });

describe("camada de mapa do estúdio", () => {
  test("a base abre com o mapa, e só aceita uma pergunta de cidade", () => {
    expect(base().layers[0]).toMatchObject({ kind: "image", map: { ink: "#f4efe6", stroke: 3 } });
    expect(() => base({ slot: { field: "cidade", label: "Cidade", template: "{cidade}", textCase: "upper", maxLength: 60, example: "x" } })).toThrow(/cidade/);
    expect(() => base({ ink: "creme" })).toThrow(/#RRGGBB/);
    expect(() => base({ stroke: 0 })).toThrow();
    expect(() => base({ city: "sem barra" })).toThrow(/cidade/);
    expect(base({ city: "/MT" }).layers[0]).toMatchObject({ map: { city: "/MT" } }); // só o estado
    expect(base({ city: "" }).layers[0]).toMatchObject({ map: { city: "" } }); // nenhum
  });

  test("uma base com o destaque antigo do município ainda abre, e o município não é mais marcado", async () => {
    const old = base({ highlight: "#c9a33a" });
    expect(old.layers[0]).not.toHaveProperty("map.highlight");
    expect((await draw(withCity("Florianópolis/SC"))).fills).toEqual([]);
  });

  test("a cidade escolhida vira a resposta do mapa; sem cidade ou com lixo, o mapa fica sem cidade", () => {
    const b = base();
    expect(fieldEdits(b, { cidade: "São Leopoldo/RS" })[0]).toMatchObject({ id: "mapa", text: "São Leopoldo/RS" });
    expect(fieldEdits(b, { cidade: "lixo" })[0].text).toBe("");
    expect(withCity("São Leopoldo/RS").layers[0]).toMatchObject({ map: { city: "São Leopoldo/RS" } });
    expect(validateArtworkInput(b, templateId, { fields: { cidade: "São Leopoldo/RS" } }).ok).toBe(true);
  });

  test("o estado escolhido sem cidade vira \"/UF\"; o estado vazio apaga o mapa", () => {
    expect(fieldEdits(base(), { cidade: "", [stateKey("cidade")]: "AM" })[0].text).toBe("/AM");
    expect(answered({ cidade: "", [stateKey("cidade")]: "AM" }).layers[0]).toMatchObject({ map: { city: "/AM" } });
    expect(fieldEdits(base(), { cidade: "Manaus/AM", [stateKey("cidade")]: "AM" })[0].text).toBe("Manaus/AM");
    expect(fieldEdits(base(), { cidade: "São Leopoldo/RS", [stateKey("cidade")]: "" })[0].text).toBe("");
    // a chave do estado nunca vai para o pedido: o servidor só lê a cidade
    const checked = validateArtworkInput(base(), templateId, { fields: { cidade: "Manaus/AM", [stateKey("cidade")]: "RS" } });
    expect(checked.ok && checked.artwork.layers[0].text).toBe("Manaus/AM");
    expect(checked.ok && JSON.stringify(checked.artwork)).not.toContain("cidade:uf");
  });

  test("desenha os municípios do estado em traço fino da cor da tinta, sem pintar nenhum", async () => {
    const calls = await draw(withCity("São Leopoldo/RS"));
    const { rings } = (await loadMaps(["RS"])).RS;
    expect(calls.moves).toHaveLength(rings.length);
    expect(calls.fills).toEqual([]);
    expect(calls.strokes).toEqual([{ color: "#f4efe6", width: 3 }]);
  });

  test("o estado cabe na caixa, centrado de lado e encostado no topo dela", async () => {
    const calls = await draw(withCity("Manaus/AM"));
    const am = (await loadMaps(["AM"])).AM;
    const [left, top] = [635, 500];
    const box = { w: 3000, h: 3000 }; // o desenho do fixture é 1×1, então a caixa é quadrada
    const fit = Math.min(box.w / am.w, box.h / am.h);
    const x0 = left + (box.w - am.w * fit) / 2;
    const xs = calls.moves.map(([x]) => x);
    expect(Math.min(...xs)).toBeGreaterThanOrEqual(x0 - 1);
    expect(Math.max(...xs)).toBeLessThanOrEqual(x0 + am.w * fit + 1);
    // o primeiro ponto do primeiro anel cai onde o desenho manda a partir do canto de cima da caixa: encostado no topo, não no meio dela
    expect(calls.moves[0][0]).toBeCloseTo(x0 + am.rings[0][0] * fit);
    expect(calls.moves[0][1]).toBeCloseTo(top + am.rings[0][1] * fit);
  });

  test("a base ainda sem resposta desenha o estado do exemplo; resposta vazia, que não é cidade ou estado sem arquivo não desenha nada", async () => {
    expect((await draw(base())).moves.length).toBeGreaterThan(0); // o estúdio e a miniatura do modelo mostram o mapa do exemplo
    expect((await draw(withCity("lixo"))).moves).toHaveLength(0);
    expect((await draw(base({ city: "" }))).moves).toHaveLength(0);
    expect((await draw(base({ city: "/ZZ" }))).moves).toHaveLength(0); // sem arquivo de mapa
    expect((await draw(withCity("Foz do Iguaçu/PR"))).moves.length).toBeGreaterThan(0);
    expect((await draw(answered({ cidade: "", [stateKey("cidade")]: "MT" }))).moves.length).toBeGreaterThan(0);
  });

  test("os 27 estados têm arquivo, cada município da lista de cidades tem desenho e cada arquivo cabe no orçamento", async () => {
    const dir = path.join(__dirname, "../../src/lib/print-studio/maps/estados");
    expect(readdirSync(dir).sort()).toEqual(BRAZIL_UFS.map((uf) => `${uf}.json`).sort());
    const maps = await loadMaps(BRAZIL_UFS);
    for (const uf of BRAZIL_UFS) {
      expect(statSync(path.join(dir, `${uf}.json`)).size, uf).toBeLessThan(260 * 1024);
      const cities = (municipios as [string, string, string][]).filter(([, , state]) => state === uf).length;
      expect(maps[uf].rings.length, uf).toBeGreaterThanOrEqual(cities - 2); // um município minúsculo some na simplificação; os vizinhos o contornam
      expect(maps[uf].w).toBeGreaterThan(0);
    }
  });

  test("só o arquivo do estado pedido é carregado", async () => {
    expect(Object.keys(await loadMaps(["SP", "SP", "XX"]))).toEqual(["SP"]);
    expect(mapStates(withCity("Cuiabá/MT"))).toEqual(["MT"]);
    expect(mapStates(answered({ cidade: "", [stateKey("cidade")]: "" }))).toEqual([]);
  });

  test("o servidor desenha o mesmo mapa, só em traço da cor da tinta", async () => {
    const png = await renderProjectPng(withCity("Florianópolis/SC"), 854);
    const { data: pixels, info } = await sharp(png).raw().toBuffer({ resolveWithObject: true });
    let ink = 0;
    let other = 0;
    for (let i = 0; i < pixels.length; i += info.channels) {
      if (pixels[i + 3] < 200) continue;
      if (Math.abs(pixels[i] - 0xf4) < 6 && Math.abs(pixels[i + 1] - 0xef) < 6 && Math.abs(pixels[i + 2] - 0xe6) < 6) ink++;
      else other++;
    }
    expect(ink).toBeGreaterThan(300);
    expect(other).toBeLessThan(ink); // as bordas suavizadas do traço, nada de outra cor cheia
  });
});

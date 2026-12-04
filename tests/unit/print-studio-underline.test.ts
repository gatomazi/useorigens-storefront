import { describe, expect, test } from "vitest";
import { parseProject, resizeProject, type PrintProject } from "@/lib/print-studio/model";
import { paintProject, type RenderResources } from "@/lib/print-studio/renderer";

const base = (over: Record<string, unknown> = {}, text = "LÁ DE SCHARLAU"): PrintProject => parseProject(JSON.parse(JSON.stringify({
  version: 1, name: "Seu bairro", width: 4270, height: 4900, dpi: 300, background: null, reference: null, fonts: [],
  layers: [{ id: "bairro", kind: "text", name: "Lá de {bairro}", text, x: 335, y: 150, visible: true, fontId: "hanken", fontSize: 230, weight: 400, color: "#f2f0ef", letterSpacing: 0, lineHeight: 1, align: "center", boxWidth: 3600,
    underline: { color: "#d6ba8d", width: 11, gap: 35, extension: 50, circle: 20, skip: 2, ...over } }],
})));

/** A canvas that records the text, the rule and the dot, with every letter 10 px wide and 100 px tall. */
function recorder() {
  const calls = { texts: [] as { text: string; x: number; y: number }[], lines: [] as { from: [number, number]; to: [number, number]; color: string; width: number }[], dots: [] as { x: number; y: number; r: number; color: string }[] };
  const state: Record<string, unknown> = { fillStyle: "", strokeStyle: "", lineWidth: 0 };
  let from: [number, number] = [0, 0];
  let to: [number, number] = [0, 0];
  const context = new Proxy({
    scale() {}, fillRect() {}, save() {}, restore() {}, beginPath() {}, closePath() {},
    measureText: (t: string) => ({ width: [...t].length * 10, actualBoundingBoxAscent: 100, actualBoundingBoxDescent: 0 }),
    fillText: (text: string, x: number, y: number) => calls.texts.push({ text, x, y }), strokeText() {},
    moveTo: (x: number, y: number) => { from = [x, y]; }, lineTo: (x: number, y: number) => { to = [x, y]; },
    stroke: () => calls.lines.push({ from, to, color: String(state.strokeStyle), width: Number(state.lineWidth) }),
    arc: (x: number, y: number, r: number) => { from = [x, y]; calls.dots.push({ x, y, r, color: "" }); },
    fill: () => { calls.dots[calls.dots.length - 1].color = String(state.fillStyle); },
  } as Record<string, unknown>, { get: (t, k) => (k in t ? t[k as string] : state[k as string]), set: (_, k, v) => ((state[k as string] = v), true) }) as unknown as CanvasRenderingContext2D;
  return { calls, canvas: { getContext: () => context, width: 0, height: 0 } as unknown as HTMLCanvasElement };
}
const draw = (project: PrintProject) => {
  const rec = recorder();
  paintProject(rec.canvas, project, { families: new Map([["hanken", "Hanken"]]), images: new Map(), maps: undefined } as unknown as RenderResources, 4270);
  return rec.calls;
};

describe("sublinhado da camada de texto", () => {
  test("a base lê o sublinhado e recusa um que não é um traço", () => {
    expect(base().layers[0]).toMatchObject({ underline: { color: "#d6ba8d", width: 11, gap: 35, extension: 50, circle: 20, skip: 2 } });
    expect(() => base({ color: "bege" })).toThrow(/#RRGGBB/);
    expect(() => base({ width: 0 })).toThrow();
    expect(() => base({ skip: 11 })).toThrow();
  });

  test("começa depois das palavras puladas, vai até o fim do texto mais a extensão e termina num ponto, na cor própria", () => {
    const { texts, lines, dots } = draw(base());
    // 14 letras de 10 px, centradas na caixa de 3600 px que começa em 335: o texto vai de 335 + (3600 − 140) / 2 = 2065 a 2205 …
    expect(texts).toEqual([{ text: "LÁ DE SCHARLAU", x: 2065, y: 150 + 100 }]);
    // … e o traço começa depois de "LÁ DE " (6 letras = 60 px), vai até 2205 + 50, a 35 px abaixo da linha de base.
    expect(lines).toEqual([{ from: [2125, 285], to: [2255, 285], color: "#d6ba8d", width: 11 }]);
    expect(dots).toEqual([{ x: 2255, y: 285, r: 20, color: "#d6ba8d" }]);
  });

  test("acompanha o texto: um bairro mais comprido alonga o traço", () => {
    const longer = draw(base({}, "LÁ DA JARDIM BOTÂNICO ALTO")).lines[0];
    expect(longer.to[0] - longer.from[0]).toBe((26 - 6) * 10 + 50); // 26 letras, 6 puladas, mais a extensão
  });

  test("sem ponto quando o raio é 0, e sem traço quando não sobra palavra depois das puladas", () => {
    expect(draw(base({ circle: 0 })).dots).toEqual([]);
    expect(draw(base({}, "LÁ DE")).lines).toEqual([]);
    expect(draw(base({ skip: 0 })).lines[0].from[0]).toBe(2065);
  });

  test("ao mudar o tamanho da estampa, o traço muda junto", () => {
    expect(resizeProject(base(), 2135, 2450).layers[0]).toMatchObject({ underline: { width: 5.5, gap: 17.5, extension: 25, circle: 10, skip: 2 } });
  });
});

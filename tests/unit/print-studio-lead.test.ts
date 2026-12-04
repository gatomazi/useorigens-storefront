import { readFileSync } from "node:fs";
import path from "node:path";
import { createCanvas, GlobalFonts } from "@napi-rs/canvas";
import { describe, expect, test } from "vitest";
import { parseProject, type PrintProject } from "@/lib/print-studio/model";
import { paintProject, type RenderResources } from "@/lib/print-studio/renderer";

const layer = (over: Record<string, unknown> = {}, text = "LÁ DE BOTUVERÁ") => ({
  id: "bairro", kind: "text", name: "Lá de {bairro}", text, x: 0, y: 150, visible: true, fontId: "hanken", fontSize: 230, weight: 400, color: "#f2f0ef", letterSpacing: 0, lineHeight: 1, align: "center", boxWidth: 300, lead: 2,
  underline: { color: "#d6ba8d", width: 11, gap: 35, extension: 50, circle: 20, skip: 2 }, ...over,
});
const project = (over: Record<string, unknown> = {}, text?: string): PrintProject => parseProject(JSON.parse(JSON.stringify({
  version: 1, name: "Seu bairro", width: 4270, height: 4900, dpi: 300, background: null, reference: null, fonts: [], layers: [layer(over, text)],
})));

/** A canvas that records the lines and the rule, with every letter 10 px wide and the capitals 100 px tall. */
function recorder() {
  const calls = { texts: [] as { text: string; x: number; y: number }[], lines: [] as { from: [number, number]; to: [number, number] }[] };
  const state: Record<string, unknown> = { fillStyle: "", strokeStyle: "", lineWidth: 0 };
  let from: [number, number] = [0, 0];
  let to: [number, number] = [0, 0];
  const context = new Proxy({
    scale() {}, fillRect() {}, save() {}, restore() {}, beginPath() {}, closePath() {}, arc() {}, fill() {},
    measureText: (t: string) => ({ width: [...t].length * 10, actualBoundingBoxAscent: 100, actualBoundingBoxDescent: 0 }),
    fillText: (text: string, x: number, y: number) => calls.texts.push({ text, x, y }), strokeText() {},
    moveTo: (x: number, y: number) => { from = [x, y]; }, lineTo: (x: number, y: number) => { to = [x, y]; },
    stroke: () => calls.lines.push({ from, to }),
  } as Record<string, unknown>, { get: (t, k) => (k in t ? t[k as string] : state[k as string]), set: (_, k, v) => ((state[k as string] = v), true) }) as unknown as CanvasRenderingContext2D;
  return { calls, canvas: { getContext: () => context, width: 0, height: 0 } as unknown as HTMLCanvasElement };
}
const draw = (p: PrintProject) => {
  const rec = recorder();
  paintProject(rec.canvas, p, { families: new Map([["hanken", "Hanken"]]), images: new Map(), maps: undefined } as unknown as RenderResources, 4270);
  return rec.calls;
};
const linesOf = (over: Record<string, unknown>, text: string) => draw(project(over, text)).texts.map((t) => t.text);

describe("texto com abertura (LÁ DE) quebrado como a Origem", () => {
  test("cabendo na caixa, fica numa linha só, com o sublinhado só no nome", () => {
    const { texts, lines } = draw(project());
    expect(texts).toEqual([{ text: "LÁ DE BOTUVERÁ", x: 80, y: 250 }]); // 14 letras de 10 px, centradas nos 300 px
    expect(lines).toEqual([{ from: [140, 285], to: [270, 285] }]); // depois de "LÁ DE " (60 px), até o fim do texto mais 50
  });

  test("passando da caixa, a abertura fica numa linha e o nome na de baixo, sublinhado inteiro", () => {
    const { texts, lines } = draw(project({}, "LÁ DE SANTA TEREZINHA DE ITAIPU")); // 31 letras: um a mais que a caixa
    expect(texts).toEqual([{ text: "LÁ DE", x: 125, y: 250 }, { text: "SANTA TEREZINHA DE ITAIPU", x: 25, y: 480 }]);
    expect(lines).toEqual([{ from: [25, 515], to: [325, 515] }]); // o nome inteiro, não só depois de duas palavras
  });

  test("o nome que não cabe sozinho é dividido onde as duas linhas ficam mais parecidas", () => {
    expect(linesOf({}, "LÁ DA VILA BELA DA SANTÍSSIMA TRINDADE")).toEqual(["LÁ DA VILA BELA DA", "SANTÍSSIMA TRINDADE"]);
    const { lines } = draw(project({}, "LÁ DA VILA BELA DA SANTÍSSIMA TRINDADE"));
    expect(lines).toHaveLength(1);
    expect(lines[0].from[0]).toBe(55); // começa no começo da segunda linha (190 px, centrada nos 300): nenhuma palavra do nome é pulada
  });

  test("uma palavra só, mais larga que a caixa, não tem onde quebrar: encolhe", () => {
    expect(linesOf({}, "LÁ DE PNEUMOULTRAMICROSCOPICOSSILICOVULCANOCONIOTICO")).toEqual(["LÁ DE", "PNEUMOULTRAMICROSCOPICOSSILICOVULCANOCONIOTICO"]);
  });

  test("sem abertura ou sem caixa, o texto fica como está, com as quebras que já tem", () => {
    expect(linesOf({ lead: undefined }, "LÁ DE SANTA TEREZINHA DE ITAIPU")).toEqual(["LÁ DE SANTA TEREZINHA DE ITAIPU"]);
    expect(linesOf({ boxWidth: undefined }, "LÁ DE SANTA TEREZINHA DE ITAIPU")).toEqual(["LÁ DE SANTA TEREZINHA DE ITAIPU"]);
    expect(linesOf({ lead: undefined }, "UMA\nDUAS")).toEqual(["UMA", "DUAS"]);
  });

  test("a abertura é só de palavras: um texto sem nome depois dela não quebra", () => {
    expect(linesOf({}, "LÁ DE")).toEqual(["LÁ DE"]);
  });
});

// Os mesmos quatro casos do `calcular_linhas` da Origem (arte-lojas/gerar_arte_completa.py), na fonte e no tamanho de lá.
describe("a quebra com a fonte da Origem", () => {
  const FONT = path.join(__dirname, "../../assets/print-studio/fonts/XiangcuiKesong-Maiusculas.ttf");
  GlobalFonts.register(readFileSync(FONT), "kesong-test");
  const set = (name: string, article = "DE") => {
    const p = project({ boxWidth: 3600, x: 335 }, `LÁ ${article} ${name.toUpperCase()}`);
    const canvas = createCanvas(1, 1);
    const context = canvas.getContext("2d");
    const texts: string[] = [];
    const fillText = context.fillText.bind(context);
    context.fillText = ((text: string, ...rest: [number, number]) => { texts.push(text); fillText(text, ...rest); }) as typeof context.fillText;
    paintProject(canvas as unknown as HTMLCanvasElement, { ...p, fonts: [] }, { families: new Map([["hanken", '"kesong-test"']]), images: new Map(), maps: undefined } as unknown as RenderResources, 4270);
    return texts;
  };

  test("cabendo em 3600 px, uma linha", () => {
    expect(set("Botuverá")).toEqual(["LÁ DE BOTUVERÁ"]);
    expect(set("Foz do Iguaçu")).toEqual(["LÁ DE FOZ DO IGUAÇU"]);
    expect(set("São José dos Pinhais")).toEqual(["LÁ DE SÃO JOSÉ DOS PINHAIS"]);
  });

  test("o nome cabendo sozinho vai embaixo de \"LÁ DE\"", () => {
    expect(set("São Sebastião do Paraíso")).toEqual(["LÁ DE", "SÃO SEBASTIÃO DO PARAÍSO"]);
    expect(set("Lagoa dos Três Cantos")).toEqual(["LÁ DE", "LAGOA DOS TRÊS CANTOS"]);
  });

  test("o nome comprido é dividido no ponto mais equilibrado", () => {
    expect(set("Santa Terezinha de Itaipu")).toEqual(["LÁ DE SANTA", "TEREZINHA DE ITAIPU"]);
    expect(set("Vila Bela da Santíssima Trindade")).toEqual(["LÁ DE VILA BELA DA", "SANTÍSSIMA TRINDADE"]);
    expect(set("Conceição do Mato Dentro")).toEqual(["LÁ DE CONCEIÇÃO", "DO MATO DENTRO"]);
    expect(set("Santo Antônio da Patrulha")).toEqual(["LÁ DE SANTO ANTÔNIO", "DA PATRULHA"]);
  });
});

import { describe, expect, test } from "vitest";
import { artworkFields, composeArtwork, fieldDisplay, fieldEdits, fieldsCopy, fieldsSummary, initialFieldValues, validateArtworkInput } from "@/lib/customization/artwork";
import { parseProject, type TextLayer } from "@/lib/print-studio/model";
import { lendas, PALETTE, templateId } from "../fixtures/lendas-base";
import { paintProject, type RenderResources } from "@/lib/print-studio/renderer";

const ids = (fields: { id: string }[]) => fields.map((f) => f.id);

describe("Lendas: linhas e cor de cada linha", () => {
  test("pergunta cada linha seguida da cor dela, e só a primeira é obrigatória", () => {
    const fields = artworkFields(lendas());
    expect(ids(fields)).toEqual(["linha1", "cor1", "linha2", "cor2", "linha3", "cor3", "linha4", "cor4", "linha5", "cor5", "linha6", "cor6"]);
    expect(fields.filter((f) => f.input !== "choice").map((f) => !f.optional)).toEqual([true, false, false, false, false, false]);
    expect(fields[1]).toMatchObject({ input: "choice", for: "linha1", example: "#d46a3a" });
    expect(fields[1].options?.map((o) => o.label)).toEqual(PALETTE.map(([, label]) => label));
  });

  test("a prévia começa nas cores da posição e as linhas opcionais começam vazias", () => {
    const values = initialFieldValues(lendas());
    expect(values.linha1).toBe("PAI,");
    expect(values.linha2).toBe("");
    expect(values.cor3).toBe("#2f6f68");
  });

  test("cada linha sai na cor escolhida; sem escolha, na cor da posição", () => {
    const edits = fieldEdits(lendas(), { linha1: "Mãe", linha2: "Gaúcha", cor2: "#026495", linha3: "Lenda", cor3: "#nada" });
    expect(edits.map((e) => e.text)).toEqual(["MÃE", "GAÚCHA", "LENDA", "", "", ""]);
    expect(edits.map((e) => e.color)).toEqual(["#d46a3a", "#026495", "#2f6f68", "#9a9a9a", "#026495", "#d6c1a3"]);
  });

  test("a cor aceita maiúsculas e a arte composta guarda posição, fonte e tamanho da base", () => {
    const base = lendas();
    const composed = composeArtwork(base, fieldEdits(base, { linha1: "Pai", cor1: "#D6C1A3" })).layers as TextLayer[];
    expect(composed[0].color).toBe("#d6c1a3");
    for (const [i, layer] of composed.entries()) {
      const before = base.layers[i] as TextLayer;
      expect([layer.x, layer.y, layer.fontSize, layer.fontId, layer.boxWidth]).toEqual([before.x, before.y, before.fontSize, before.fontId, before.boxWidth]);
    }
  });

  test("aceita de 1 a 6 linhas, em ordem, e guarda o texto e a cor de cada uma", () => {
    const ok = (fields: Record<string, string>) => validateArtworkInput(lendas(), templateId, { fields });
    expect(ok({ linha1: "Pai" }).ok).toBe(true);
    const six = ok({ linha1: "Pai", linha2: "Gaúcho", linha3: "Pescador", linha4: "Churrasqueiro", linha5: "Corredor", linha6: "Lenda", cor6: "#d6c1a3" });
    expect(six.ok && six.artwork.layers.map((l) => [l.text, l.color])).toEqual([["PAI", "#d46a3a"], ["GAÚCHO", "#c9a33a"], ["PESCADOR", "#2f6f68"], ["CHURRASQUEIRO", "#9a9a9a"], ["CORREDOR", "#026495"], ["LENDA", "#d6c1a3"]]);
    expect(six.ok && six.artwork.fields?.filter((f) => f.id.startsWith("cor")).map((f) => f.value)).toEqual(["#d46a3a", "#c9a33a", "#2f6f68", "#9a9a9a", "#026495", "#d6c1a3"]);
  });

  test("recusa a primeira linha vazia, linha depois de um buraco, cor fora das seis e texto fora das regras", () => {
    const errorsOf = (fields: Record<string, string>) => {
      const r = validateArtworkInput(lendas(), templateId, { fields });
      return r.ok ? [] : r.errors.map((e) => `${e.key}: ${e.message}`);
    };
    expect(errorsOf({ linha1: "" })).toEqual(["artwork.linha1: Linha 1: escreva o texto da linha"]);
    expect(errorsOf({ linha1: "Pai", linha3: "Lenda" })).toEqual(["artwork.linha2: Preencha a linha 2 antes da linha 3"]);
    expect(errorsOf({ linha1: "Pai", cor1: "#123456" })).toEqual(["artwork.cor1: Cor da linha 1: escolha uma das cores da lista"]);
    expect(errorsOf({ linha1: "Pai", cor1: "laranja" })).toHaveLength(1);
    expect(errorsOf({ linha1: "<b>Pai</b>" })).toHaveLength(1);
    expect(errorsOf({ linha1: "ABCDEFGHIJKLMNOPQRS" })).toHaveLength(1); // 19 letras: o limite da linha é 18
    expect(errorsOf({ linha1: "Pai\nMãe" })).toHaveLength(1);
    expect(errorsOf({ linha1: "Pai, Gaúcho 2025!" })).toEqual([]);
    expect(errorsOf({ linha1: "Jÿ" })).toHaveLength(1); // "ÿ" não é letra do português, e uma das fontes não tem o "Ÿ"
  });

  test("o resumo mostra o nome da cor, e a linha vazia some", () => {
    const base = lendas();
    expect(fieldsSummary(base, { linha1: "Pai,", cor1: "#d46a3a", linha2: "Gaúcho", cor2: "#026495", linha3: "" })).toBe("Pai, (Laranja) · Gaúcho (Azul)");
    const choice = artworkFields(base)[1];
    expect(fieldDisplay(choice, "#C9A33A")).toBe("Dourado");
    expect(fieldDisplay(choice, "#000000")).toBe("");
  });

  test("os textos da página falam de linhas e de cores", () => {
    expect(fieldsCopy(lendas())).toMatchObject({ legend: "Escreva as linhas da estampa", check: "Conferi as linhas e as cores" });
  });

  test("desenha a linha vazia sem erro e na cor escolhida", () => {
    const base = lendas();
    const project = composeArtwork(base, fieldEdits(base, { linha1: "Pai", cor1: "#026495" }));
    const drawn: { text: string; fill: string }[] = [];
    const context = new Proxy({ measureText: (t: string) => ({ width: t.length * 100, actualBoundingBoxAscent: 400, actualBoundingBoxDescent: 0 }), fillText: (text: string) => drawn.push({ text, fill: String(context.fillStyle) }), fillStyle: "", scale() {}, fillRect() {} } as Record<string, unknown>, { set: (t, k, v) => ((t[k as string] = v), true) }) as unknown as CanvasRenderingContext2D;
    const canvas = { getContext: () => context, width: 0, height: 0 } as unknown as HTMLCanvasElement;
    const families = new Map(project.fonts.map((f) => [f.id, `"${f.id}"`]));
    paintProject(canvas, project, { families, images: new Map() } as unknown as RenderResources, 427);
    expect(drawn[0]).toEqual({ text: "PAI", fill: "#026495" });
    expect(drawn.slice(1).every((d) => d.text === "")).toBe(true);
  });

  test("o bloco de linhas fica centrado pela linha mais larga, com as linhas alinhadas entre si", () => {
    const base = lendas();
    const project = composeArtwork(base, fieldEdits(base, { linha1: "AB", linha2: "ABCD", linha3: "ABC" }));
    const drawn: { text: string; x: number }[] = [];
    const context = new Proxy({ measureText: (t: string) => ({ width: t.length * 100, actualBoundingBoxAscent: 400, actualBoundingBoxDescent: 0 }), fillText: (text: string, x: number) => drawn.push({ text, x }), scale() {}, fillRect() {} } as Record<string, unknown>, { set: (t, k, v) => ((t[k as string] = v), true) }) as unknown as CanvasRenderingContext2D;
    const canvas = { getContext: () => context, width: 0, height: 0 } as unknown as HTMLCanvasElement;
    const families = new Map(project.fonts.map((f) => [f.id, `"${f.id}"`]));
    paintProject(canvas, project, { families, images: new Map() } as unknown as RenderResources, 4270);
    const first = base.layers[0] as TextLayer;
    // A caixa tem boxWidth; a linha mais larga ("ABCD", 400) ocupa o meio dela, e as outras começam no mesmo x.
    const left = first.x + (first.boxWidth! - 400) / 2;
    expect(drawn.filter((d) => d.text).map((d) => [d.text, d.x])).toEqual([["AB", left], ["ABCD", left], ["ABC", left]]);
  });

  test("uma base sem blockCenter continua alinhada à esquerda da caixa", () => {
    const base = lendas();
    const plain = parseProject(JSON.parse(JSON.stringify({ ...base, layers: base.layers.map((l) => ({ ...l, blockCenter: undefined, groupId: undefined })) })));
    expect(plain.layers.every((l) => l.kind === "text" && !l.blockCenter)).toBe(true);
    expect(base.layers.every((l) => l.kind === "text" && l.blockCenter && l.groupId === "lendas")).toBe(true);
  });
});

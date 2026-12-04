import { describe, expect, test } from "vitest";
import { artworkFields, fieldEdits, fieldsSummary, initialFieldValues, validateArtworkInput } from "@/lib/customization/artwork";
import { newTextLayer, parseProject, type PrintProject } from "@/lib/print-studio/model";

const templateId = "1792427199785-94f180a0-474a-4a75-9fae-1fbdd72f2aa8";
const ARTICLES = ["DE", "DA", "DO"].map((value) => ({ value, label: value }));
// "LÁ {artigo} {bairro}": the customer picks DE, DA or DO and writes the neighbourhood.
const bairro = (template = "LÁ {artigo} {bairro}"): PrintProject => parseProject(JSON.parse(JSON.stringify({
  version: 1, name: "Seu bairro", width: 4270, height: 4900, dpi: 300, background: null, reference: null,
  fonts: [{ id: "font-kesong", name: "Kesong", weight: 400, dataUrl: "data:application/octet-stream;base64,AA==" }],
  layers: [{ ...newTextLayer("texto"), name: "Bairro", text: "LÁ DE SCHARLAU", fontId: "font-kesong", color: "#f4efe6",
    slot: { field: "bairro", label: "Bairro", template, textCase: "upper", maxLength: 30, example: "Scharlau", input: "line",
      choice: { field: "artigo", label: "Artigo", target: "text", options: ARTICLES, default: "DE" } } }],
})));

describe("escolha que preenche o texto (DE, DA, DO)", () => {
  test("pergunta o artigo antes do bairro, que é a ordem do que se lê", () => {
    expect(artworkFields(bairro()).map((f) => f.id)).toEqual(["artigo", "bairro"]);
    expect(artworkFields(bairro())[0]).toMatchObject({ input: "choice", pick: "text", for: "bairro", example: "DE" });
    expect(initialFieldValues(bairro())).toEqual({ artigo: "DE", bairro: "Scharlau" });
  });

  test("monta o texto com o artigo escolhido; sem escolha, o padrão (DE)", () => {
    const text = (values: Record<string, string>) => fieldEdits(bairro(), values)[0].text;
    expect(text({ bairro: "Scharlau" })).toBe("LÁ DE SCHARLAU");
    expect(text({ artigo: "DA", bairro: "Scharlau" })).toBe("LÁ DA SCHARLAU");
    expect(text({ artigo: "do", bairro: "centro" })).toBe("LÁ DO CENTRO");
    expect(text({ artigo: "EM", bairro: "centro" })).toBe("LÁ DE CENTRO"); // fora das opções, volta ao padrão
    expect(fieldEdits(bairro(), { artigo: "DA", bairro: "Vila Nova" })[0].color).toBe("#f4efe6"); // a cor é a da base
  });

  test("o servidor aceita só as opções da base e guarda o artigo escolhido", () => {
    const ok = validateArtworkInput(bairro(), templateId, { fields: { artigo: "DA", bairro: "Scharlau" } });
    expect(ok.ok && ok.artwork.layers[0].text).toBe("LÁ DA SCHARLAU");
    expect(ok.ok && ok.artwork.fields).toEqual([{ id: "artigo", label: "Artigo", value: "DA", display: "DA", for: "bairro" }, { id: "bairro", label: "Bairro", value: "Scharlau" }]);
    const bad = validateArtworkInput(bairro(), templateId, { fields: { artigo: "EM", bairro: "Scharlau" } });
    expect(bad.ok ? [] : bad.errors).toEqual([{ key: "artwork.artigo", message: "Artigo: escolha uma das opções da lista" }]);
    expect(validateArtworkInput(bairro(), templateId, { fields: { bairro: "Scharlau" } }).ok).toBe(true); // sem escolha = DE
  });

  test("o resumo conta o artigo antes do bairro", () => {
    expect(fieldsSummary(bairro(), { artigo: "DA", bairro: "Scharlau" })).toBe("DA Scharlau");
  });

  test("a base recusa uma escolha de texto que não tem o buraco no modelo, ou opção que não é palavra", () => {
    expect(() => bairro("LÁ DE {bairro}")).toThrow(/escolha/);
    const base = JSON.parse(JSON.stringify(bairro()));
    base.layers[0].slot.choice.options[0].value = "de";
    expect(() => parseProject(base)).toThrow(/maiúsculas/);
  });
});

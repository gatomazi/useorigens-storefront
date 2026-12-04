import { describe, expect, test } from "vitest";
import { newTextLayer, parseProject, type PrintProject, type SlotChoice, type TextSlot } from "@/lib/print-studio/model";

const options = [{ value: "#D46A3A", label: "Laranja" }, { value: "#C9A33A", label: "Dourado" }, { value: "#2F6F68", label: "Verde-azulado" }];
const choice = (over: Partial<SlotChoice> = {}): SlotChoice => ({ field: "cor1", label: "Cor da linha 1", target: "color", options, default: "#D46A3A", ...over });
const slot = (over: Partial<TextSlot> = {}): TextSlot => ({ field: "linha1", label: "Linha 1", template: `{${over.field ?? "linha1"}}`, textCase: "upper", maxLength: 16, example: "PAI,", choice: choice(), ...over });
const project = (slots: TextSlot[]): PrintProject => ({
  version: 1, name: "Lendas", width: 4270, height: 4900, dpi: 300, background: null, reference: null, fonts: [],
  layers: slots.map((s, i) => ({ ...newTextLayer(`linha${i + 1}`), text: s.example, slot: s })),
});
// parseProject reads what the studio saves, so the fixtures go through JSON like a saved file does.
const open = (p: PrintProject) => parseProject(JSON.parse(JSON.stringify(p)));

describe("campo de escolha de cor e linha opcional na base", () => {
  test("uma base com escolha e linha opcional abre e guarda as cores em minúsculas", () => {
    const opened = open(project([slot(), slot({ field: "linha2", label: "Linha 2", optional: true, choice: choice({ field: "cor2", label: "Cor da linha 2", default: "#C9A33A" }) })]));
    const [first, second] = opened.layers.map((l) => (l.kind === "text" ? l.slot! : null));
    expect(first?.choice?.options.map((o) => o.value)).toEqual(["#d46a3a", "#c9a33a", "#2f6f68"]);
    expect(first?.choice?.default).toBe("#d46a3a");
    expect(first?.optional).toBeUndefined();
    expect(second?.optional).toBe(true);
  });

  test("recusa escolha mal formada", () => {
    expect(() => open(project([slot({ choice: choice({ default: "#000000" }) })]))).toThrow(/padrão/);
    expect(() => open(project([slot({ choice: choice({ options: [options[0]] }) })]))).toThrow(/2 a 8/);
    expect(() => open(project([slot({ choice: choice({ options: Array.from({ length: 9 }, (_, i) => ({ value: `#00000${i}`, label: `Cor ${i}` })) }) })]))).toThrow(/2 a 8/);
    expect(() => open(project([slot({ choice: choice({ options: [options[0], options[0]] }) })]))).toThrow(/repetida/);
    expect(() => open(project([slot({ choice: choice({ options: [{ value: "laranja", label: "Laranja" }, options[1]] }) })]))).toThrow(/#RRGGBB/);
    expect(() => open(project([slot({ choice: choice({ target: "font" as "color" }) })]))).toThrow(/escolha/);
    expect(() => open(project([slot({ optional: "sim" as unknown as boolean })]))).toThrow(/personalização/);
  });

  test("o campo da escolha não repete o do texto nem o de outra escolha", () => {
    expect(() => open(project([slot({ choice: choice({ field: "linha1" }) })]))).toThrow(/escolha/);
    expect(() => open(project([slot(), slot({ field: "linha2", label: "Linha 2" })]))).toThrow(/repetidos/);
    expect(() => open(project([slot(), slot({ field: "linha2", label: "Linha 2", choice: choice({ field: "linha1" }) })]))).toThrow(/escolha|repetidos/);
  });

  test("as bases de hoje, sem escolha, continuam abrindo", () => {
    const plain = open(project([slot({ choice: undefined })]));
    expect(plain.layers[0].kind === "text" && plain.layers[0].slot?.choice).toBeFalsy();
  });
});

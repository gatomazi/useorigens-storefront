import { newTextLayer, parseProject, type PrintProject, type TextLayer } from "@/lib/print-studio/model";

// The Lendas base as the studio saves it: six stacked lines, the first one required, each with its own colour to pick from the six of the art.
export const PALETTE = [["#D46A3A", "Laranja"], ["#C9A33A", "Dourado"], ["#2F6F68", "Verde-azulado"], ["#9A9A9A", "Cinza"], ["#026495", "Azul"], ["#D6C1A3", "Bege"]] as const;
export const EXAMPLES = ["PAI,", "GAÚCHO", "PESCADOR", "CHURRASQUEIRO", "", ""];
export const templateId = "1792427199785-94f180a0-474a-4a75-9fae-1fbdd72f2aa8";
export const lendas = (): PrintProject => parseProject(JSON.parse(JSON.stringify({
  version: 1, name: "Lendas", width: 4270, height: 4900, dpi: 300, background: null, reference: null,
  fonts: [{ id: "font-handelson-six", name: "Handelson Six", weight: 400, dataUrl: "data:application/octet-stream;base64,AA==" }],
  layers: EXAMPLES.map((example, i): TextLayer => ({
    ...newTextLayer(`linha${i + 1}`), name: `Linha ${i + 1}`, text: example, x: 200, y: 330 + i * 432, fontSize: 634, fontId: "font-handelson-six", weight: 400, color: "#ffffff", align: "left", boxWidth: 3870, groupId: "lendas", blockCenter: true,
    slot: { field: `linha${i + 1}`, label: `Linha ${i + 1}`, template: `{linha${i + 1}}`, textCase: "upper", maxLength: 18, example, input: "line", ...(i ? { optional: true } : {}),
      choice: { field: `cor${i + 1}`, label: `Cor da linha ${i + 1}`, target: "color", options: PALETTE.map(([value, label]) => ({ value, label })), default: PALETTE[i][0] } },
  })),
})));

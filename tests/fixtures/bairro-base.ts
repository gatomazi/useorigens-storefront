import { parseProject, type PrintProject } from "@/lib/print-studio/model";

export const bairroTemplateId = "1792427199785-94f180a0-474a-4a75-9fae-1fbdd72f2aa8";
// A 1×1 transparent PNG: the map layer's picture only gives its box the proportions.
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

/** The "Seu bairro" base as `scripts/bairro-base.py` writes it: the state map (the city question) over "LÁ {artigo} {bairro}". */
export const bairro = (): PrintProject => parseProject(JSON.parse(JSON.stringify({
  version: 1, name: "Seu bairro · camiseta escura", width: 4270, height: 4900, dpi: 300, background: null, reference: null,
  fonts: [{ id: "font-xiangcui-kesong", name: "Xiangcui Kesong", weight: 400, dataUrl: "data:application/octet-stream;base64,AA==" }],
  layers: [
    { id: "mapa", kind: "image", name: "Mapa do estado", x: 480, y: 640, visible: true, width: 3310, asset: { dataUrl: PNG, name: "mapa.png", width: 1, height: 1 },
      map: { ink: "#f2f0ef", highlight: "#e3a72f", stroke: 4, slot: { field: "cidade", label: "Cidade", template: "{cidade}", textCase: "upper", maxLength: 60, example: "São Leopoldo/RS", input: "city" } } },
    { id: "bairro", kind: "text", name: "Lá de {bairro}", text: "LÁ DE SCHARLAU", x: 335, y: 150, visible: true, fontId: "font-xiangcui-kesong", fontSize: 230, weight: 400, color: "#f2f0ef", letterSpacing: 0, lineHeight: 1, align: "center", boxWidth: 3600,
      slot: { field: "bairro", label: "Bairro", template: "LÁ {artigo} {bairro}", textCase: "upper", maxLength: 30, example: "Scharlau", input: "line",
        choice: { field: "artigo", label: "Artigo", target: "text", options: ["DE", "DA", "DO"].map((a) => ({ value: a, label: a })), default: "DE" } } },
  ],
})));

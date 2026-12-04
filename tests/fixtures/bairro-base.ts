import { parseProject, type PrintProject } from "@/lib/print-studio/model";

export const bairroTemplateId = "1792427199785-94f180a0-474a-4a75-9fae-1fbdd72f2aa8";
/** The "Seu bairro" base as `scripts/bairro-base.py` writes it (Sul, camiseta escura): a silent city question and "LÁ {artigo} {bairro}" with its rule. */
export const bairro = (): PrintProject => parseProject(JSON.parse(JSON.stringify({
  version: 1, name: "Seu bairro · camiseta escura", width: 4270, height: 4900, dpi: 300, background: null, reference: null,
  fonts: [{ id: "font-xiangcui-kesong", name: "Xiangcui Kesong", weight: 400, dataUrl: "data:application/octet-stream;base64,AA==" }],
  layers: [
    { id: "cidade", kind: "text", name: "Cidade (só pergunta, não imprime)", text: "", x: 0, y: 0, visible: true, fontId: "font-xiangcui-kesong", fontSize: 40, weight: 400, color: "#f2f0ef", letterSpacing: 0, lineHeight: 1, align: "left",
      slot: { field: "cidade", label: "Cidade", template: "{cidade}", textCase: "upper", maxLength: 60, example: "São Leopoldo/RS", input: "city", silent: true } },
    { id: "bairro", kind: "text", name: "Lá de {bairro}", text: "LÁ DE SCHARLAU", x: 335, y: 150, visible: true, fontId: "font-xiangcui-kesong", fontSize: 230, weight: 400, color: "#f2f0ef", letterSpacing: 0, lineHeight: 1, align: "center", boxWidth: 3600,
      underline: { color: "#d6ba8d", width: 11, gap: 35, extension: 50, circle: 20, skip: 2 },
      slot: { field: "bairro", label: "Bairro", template: "LÁ {artigo} {bairro}", textCase: "upper", maxLength: 30, example: "Scharlau", input: "line",
        choice: { field: "artigo", label: "Artigo", target: "text", options: ["DE", "DA", "DO"].map((a) => ({ value: a, label: a })), default: "DE" } } },
  ],
})));

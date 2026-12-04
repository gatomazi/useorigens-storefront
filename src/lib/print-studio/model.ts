/** Portable, versioned print layouts. Coordinates and type sizes are in output pixels. */
export const PROJECT_VERSION = 1;
export const MAX_PROJECT_BYTES = 32 * 1024 * 1024;
export const MAX_ASSET_BYTES = 8 * 1024 * 1024;
export const MAX_LAYERS = 40;
export const DEFAULT_FONT = "hanken";

export type PrintFont = { id: string; name: string; dataUrl: string; weight?: number };
export type ImageAsset = { dataUrl: string; name: string; width: number; height: number };
type BaseLayer = { id: string; name: string; x: number; y: number; visible: boolean; groupId?: string };
/**
 * A rule under the last line of a text, the way the Origem prints its name: `width` thick, `gap` px under the baseline, as wide as the line plus
 * `extension` px on the right, ending in a dot of `circle` px radius (0: no dot). It follows the text as it changes and has its own colour.
 * `skip`: the first words of the line the rule starts after ("LÁ DE " is not underlined, the name is).
 */
export type Underline = { color: string; width: number; gap: number; extension: number; circle: number; skip?: number };
export type TextLayer = BaseLayer & {
  kind: "text";
  text: string;
  fontId: string;
  fontSize: number;
  weight: number;
  color: string;
  letterSpacing: number;
  lineHeight: number;
  align: "left" | "center" | "right";
  /** Optional automatic text fitting, used by customer personalization bases. */
  maxWidth?: number;
  /** Fixed text box: lines align inside it and shrink to fit it, so a centered name keeps its axis whatever its length. */
  boxWidth?: number;
  /** Radius (px) of an upward arch drawn letter by letter; the box width is then the longest arc allowed. Extra lines go below on concentric arcs. */
  arc?: number;
  /** Outline (px) in the text colour, drawn under the fill to thicken a light typeface. */
  stroke?: number;
  /**
   * With `align: "left"` and a `boxWidth`: the lines stay left-aligned with each other, but the block they form (every layer of the same `groupId`)
   * is centred in the box by its widest line, so a stack of words sits in the middle of the print whatever its longest word.
   */
  blockCenter?: boolean;
  /**
   * The first `lead` words are an opener ("LÁ DE"), not the name, and the text is set as the Origem sets a place name in its `boxWidth`: on one line
   * when it fits; else the opener on one line and the name on the next; else the opener with the first words of the name and the rest below, split
   * where the two lines come out most even. The text is one run of words: its own line breaks are not used.
   */
  lead?: number;
  underline?: Underline;
  /** Filled by the customer in the storefront; the rest of a base with slots stays locked. */
  slot?: TextSlot;
};
/** `template` carries `{field}`, e.g. "NATAL DOS {sobrenome}"; layers sharing a field share one answer. */
/**
 * `maxLines` > 1 breaks a multi-word answer into balanced lines; extra lines grow downward, so use it where there is room below
 * or where the art below follows the text (`ImageLayer.pushedBy`).
 * `dropParticle` removes a leading "da/das/do/dos" from the answer where the art already says "dos" ("NATAL DOS {sobrenome}").
 */
/**
 * `input`: what the customer gives instead of free letters. "city": picks a municipality (UF, then the city with autocomplete); the answer is
 * "Nome/UF" and prints as "UF - NOME". "plate": 3 letters and 4 digits, printed as "ABC-1234". "line": one line of a stacked text, letters, digits and
 * the few marks a line of a shirt takes ("PAI,", "MATO-GROSSENSE").
 * `silent`: the answer is asked and kept with the request but nothing is printed from it (the city of a "Seu bairro" shirt: the team draws the
 * rest of the art after the order, so the preview is only an illustration).
 */
export type TextSlot = { field: string; label: string; template: string; textCase: "upper" | "title" | "none"; maxLength: number; example: string; maxLines?: number; dropParticle?: boolean; input?: "city" | "plate" | "line"; optional?: boolean; silent?: boolean; choice?: SlotChoice };
/**
 * A pick-one answer tied to a text slot, asked as its own field next to the slot's text. `target: "color"`: the options are colours (#RRGGBB) and the
 * picked one paints the slot's layer, so a line of a shirt can be orange or blue while font, size and position stay locked. `target: "text"`: the
 * options are short words ("DE", "DA", "DO") and the picked one goes where the slot's template says `{field}` ("LÁ {artigo} {bairro}").
 * `optional` on the slot: the answer may stay empty, and an empty layer draws nothing (the lines 5 and 6 of a Lendas shirt).
 */
export type SlotChoice = { field: string; label: string; target: "color" | "text"; options: { value: string; label: string }[]; default: string };
/**
 * An image layer that is drawn as the map of a customer's state instead of its picture (the asset only gives the box its proportions): every
 * municipality of the state outlined in `ink`, thin lines of `stroke` px, none of them marked. `slot` is the city question (`input: "city"`);
 * `city` is the answer put in by `composeArtwork`: "Nome/UF", or "/UF" while the customer has only picked the state, or "" for no state yet
 * (nothing is drawn). Left out (the studio, a saved template's thumbnail), the map shows the state of the slot's example city.
 */
export type MapSpec = { slot: TextSlot; city?: string; ink: string; stroke: number };
/** `pushedBy`: id of a text layer above the image; the image moves down by the height of that text's extra lines. */
export type ImageLayer = BaseLayer & { kind: "image"; asset: ImageAsset; width: number; pushedBy?: string; map?: MapSpec };
export type PrintLayer = TextLayer | ImageLayer;
export type PrintProject = {
  version: 1;
  name: string;
  width: number;
  height: number;
  dpi: number;
  background: string | null;
  layers: PrintLayer[];
  fonts: PrintFont[];
  reference: ImageAsset | null;
};

export const BUILTIN_FONTS = [
  { id: DEFAULT_FONT, name: "Hanken Grotesk" },
  { id: "big-shoulders", name: "Big Shoulders" },
  { id: "bodoni", name: "Bodoni Moda" },
] as const;

export function newId(): string { return crypto.randomUUID(); }

export function newTextLayer(id = newId()): TextLayer {
  return { id, kind: "text", name: "Texto", text: "Sua frase aqui", x: 430, y: 550, visible: true, fontId: DEFAULT_FONT, fontSize: 380, weight: 700, color: "#ffffff", letterSpacing: -8, lineHeight: 1.12, align: "left" };
}

export function createPreset(kind: "celebrar" | "peleia"): PrintProject {
  const base: PrintProject = { version: PROJECT_VERSION, name: kind === "celebrar" ? "Feliz tudo" : "Quem peleia", width: 4270, height: 4900, dpi: 300, background: null, layers: [], fonts: [], reference: null };
  if (kind === "celebrar") {
    base.layers = ["feliz natal&", "feliz ano novo&", "cuca&", "amigo secreto."].map((text, index) => ({
      ...newTextLayer(`celebrar-${index}`), text, name: `Linha ${index + 1}`, x: 420, y: 280 + index * 490, fontSize: 480, weight: 800, color: "#790b1b", letterSpacing: -18,
    }));
  } else {
    base.layers = [
      { ...newTextLayer("peleia-normal"), name: "Frase", text: "Não tá morto", x: 600, y: 550, fontSize: 390, weight: 300, letterSpacing: -8 },
      { ...newTextLayer("peleia-enfase"), name: "Destaque", text: "quem peleia", x: 600, y: 1010, fontSize: 510, weight: 800, letterSpacing: -12 },
    ];
  }
  return base;
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new Error("O projeto contém um campo inválido.");
  return value as Record<string, unknown>;
}
function string(value: unknown, max: number): string {
  if (typeof value !== "string" || value.length > max) throw new Error("O projeto contém um texto inválido ou muito longo.");
  return value;
}
function number(value: unknown, min: number, max: number): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max) throw new Error("O projeto contém uma medida fora do limite.");
  return value;
}
function color(value: unknown): string {
  if (typeof value !== "string" || !/^#[\da-f]{6}$/i.test(value)) throw new Error("Use cores no formato #RRGGBB.");
  return value;
}
function dataUrl(value: unknown, kind: "image" | "font"): string {
  const s = string(value, Math.ceil(MAX_ASSET_BYTES * 4 / 3) + 160);
  const prefix = kind === "image" ? /^data:image\/(png|jpeg|webp);base64,/ : /^data:(font\/(ttf|otf|woff2?)|application\/(octet-stream|font-woff|x-font-ttf|x-font-opentype|vnd\.ms-fontobject));base64,/;
  const header = s.match(prefix)?.[0];
  if (!header || !s.slice(header.length) || !/^[A-Za-z0-9+/]*={0,2}$/.test(s.slice(header.length))) throw new Error(kind === "image" ? "A imagem do projeto é inválida. Use PNG, JPG ou WebP." : "A fonte do projeto é inválida.");
  return s;
}
function slot(value: unknown): TextSlot {
  const s = object(value);
  const field = string(s.field, 30);
  const template = string(s.template, 200);
  if (!/^[a-z][a-z0-9-]*$/.test(field) || !template.includes(`{${field}}`)) throw new Error("O projeto contém um campo de personalização inválido.");
  if (!["upper", "title", "none"].includes(String(s.textCase))) throw new Error("O projeto contém um campo de personalização inválido.");
  if (s.input !== undefined && s.input !== "city" && s.input !== "plate" && s.input !== "line") throw new Error("O projeto contém um campo de personalização inválido.");
  if (s.optional !== undefined && typeof s.optional !== "boolean") throw new Error("O projeto contém um campo de personalização inválido.");
  if (s.silent !== undefined && typeof s.silent !== "boolean") throw new Error("O projeto contém um campo de personalização inválido.");
  const picked = s.choice === undefined ? undefined : slotChoice(s.choice, field);
  // A text choice fills a hole of the template: without `{artigo}` the answer would go nowhere.
  if (picked?.target === "text" && !template.includes(`{${picked.field}}`)) throw new Error("O projeto contém uma escolha de personalização inválida.");
  return { field, label: string(s.label, 60), template, textCase: s.textCase as TextSlot["textCase"], maxLength: number(s.maxLength, 1, 60), example: string(s.example, 60), ...(s.maxLines === undefined ? {} : { maxLines: number(s.maxLines, 1, 3) }), ...(s.dropParticle === undefined ? {} : { dropParticle: s.dropParticle === true }), ...(s.input === undefined ? {} : { input: s.input as TextSlot["input"] }), ...(s.optional === true ? { optional: true } : {}), ...(s.silent === true ? { silent: true } : {}), ...(picked ? { choice: picked } : {}) };
}
/** Colours are kept in lower case, the way `composeArtwork` paints them, so an answer is compared with the options as-is; a text option is capital letters. */
function slotChoice(value: unknown, textField: string): SlotChoice {
  const c = object(value);
  const field = string(c.field, 30);
  const target = c.target;
  if (!/^[a-z][a-z0-9-]*$/.test(field) || field === textField || (target !== "color" && target !== "text")) throw new Error("O projeto contém uma escolha de personalização inválida.");
  if (!Array.isArray(c.options) || c.options.length < 2 || c.options.length > 8) throw new Error("A escolha precisa de 2 a 8 opções.");
  const options = c.options.map((entry) => {
    const o = object(entry);
    if (target === "text") {
      const word = string(o.value, 12);
      if (!/^[A-ZÀ-ÖØ-Þ]{1,12}$/.test(word)) throw new Error("As opções de texto da escolha são palavras em maiúsculas.");
      return { value: word, label: string(o.label, 40) };
    }
    return { value: color(o.value).toLowerCase(), label: string(o.label, 40) };
  });
  const standing = target === "color" ? String(c.default).toLowerCase() : String(c.default);
  if (new Set(options.map((o) => o.value)).size !== options.length || !options.some((o) => o.value === standing)) throw new Error("A escolha tem opção repetida ou o padrão não está entre as opções.");
  return { field, label: string(c.label, 60), target, options, default: standing };
}
function mapSpec(value: unknown): MapSpec {
  const m = object(value);
  const answer = m.city === undefined ? undefined : string(m.city, 70);
  const asked = slot(m.slot);
  if (asked.input !== "city" || (answer !== undefined && answer !== "" && !/^(?:[^/]{1,60})?\/[A-Z]{2}$/.test(answer))) throw new Error("O mapa do projeto precisa de uma pergunta de cidade.");
  return { slot: asked, ...(answer === undefined ? {} : { city: answer }), ink: color(m.ink), stroke: number(m.stroke, 1, 60) };
}
function underline(value: unknown): Underline {
  const u = object(value);
  return { color: color(u.color), width: number(u.width, 1, 200), gap: number(u.gap, -200, 400), extension: number(u.extension, 0, 1000), circle: number(u.circle, 0, 200), ...(u.skip === undefined ? {} : { skip: number(u.skip, 0, 10) }) };
}
function imageAsset(value: unknown): ImageAsset {
  const a = object(value);
  const width = number(a.width, 1, 16000);
  const height = number(a.height, 1, 16000);
  if (width * height > 40_000_000) throw new Error("A imagem deve ter no máximo 40 megapixels.");
  return { dataUrl: dataUrl(a.dataUrl, "image"), name: string(a.name, 200), width, height };
}

/** Whitelist fields and validate every embedded asset before using an imported project. */
export function parseProject(input: unknown): PrintProject {
  const p = object(input);
  if (p.version !== PROJECT_VERSION) throw new Error("Versão de projeto não suportada. Abra um arquivo .origens.json exportado por este editor.");
  if (!Array.isArray(p.fonts) || p.fonts.length > 20 || !Array.isArray(p.layers) || p.layers.length > MAX_LAYERS) throw new Error("O projeto excede o limite de 20 fontes ou 40 camadas.");
  const fonts: PrintFont[] = p.fonts.map((f) => {
    const font = object(f);
    const id = string(font.id, 100);
    if (!/^font-[a-zA-Z0-9-]+$/.test(id)) throw new Error("Identificador de fonte inválido.");
    return { id, name: string(font.name, 200), dataUrl: dataUrl(font.dataUrl, "font"), ...(font.weight === undefined ? {} : { weight: number(font.weight, 100, 900) }) };
  });
  const fontIds = new Set<string>([...BUILTIN_FONTS.map((f) => f.id), ...fonts.map((f) => f.id)]);
  if (new Set(fonts.map((f) => f.id)).size !== fonts.length) throw new Error("Existem fontes duplicadas no projeto.");
  const layers: PrintLayer[] = p.layers.map((entry) => {
    const l = object(entry);
    if (typeof l.visible !== "boolean") throw new Error("Visibilidade de camada inválida.");
    const base = { id: string(l.id, 100), name: string(l.name, 100), x: number(l.x, -10000, 10000), y: number(l.y, -10000, 10000), visible: l.visible, ...(l.groupId === undefined ? {} : { groupId: string(l.groupId, 100) }) };
    if (l.kind === "image") return { ...base, kind: "image", asset: imageAsset(l.asset), width: number(l.width, 1, 10000), ...(l.pushedBy === undefined ? {} : { pushedBy: string(l.pushedBy, 100) }), ...(l.map === undefined ? {} : { map: mapSpec(l.map) }) };
    if (l.kind !== "text" || !fontIds.has(String(l.fontId)) || !["left", "center", "right"].includes(String(l.align))) throw new Error("O projeto contém uma camada ou fonte desconhecida.");
    return { ...base, kind: "text", text: string(l.text, 3000), fontId: String(l.fontId), fontSize: number(l.fontSize, 8, 2000), weight: number(l.weight, 100, 900), color: color(l.color), letterSpacing: number(l.letterSpacing, -100, 300), lineHeight: number(l.lineHeight, 0.7, 3), align: l.align as TextLayer["align"], ...(l.maxWidth === undefined ? {} : { maxWidth: number(l.maxWidth, 1, 8000) }), ...(l.boxWidth === undefined ? {} : { boxWidth: number(l.boxWidth, 1, 8000) }), ...(l.arc === undefined ? {} : { arc: number(l.arc, 100, 50000) }), ...(l.stroke === undefined ? {} : { stroke: number(l.stroke, 0, 200) }), ...(l.blockCenter === true ? { blockCenter: true } : {}), ...(l.lead === undefined ? {} : { lead: number(l.lead, 1, 10) }), ...(l.underline === undefined ? {} : { underline: underline(l.underline) }), ...(l.slot === undefined ? {} : { slot: slot(l.slot) }) };
  });
  if (new Set(layers.map((l) => l.id)).size !== layers.length) throw new Error("Existem camadas duplicadas no projeto.");
  // A pick-one field is asked once: it may not reuse a text field's name nor another pick-one's.
  const slots = layers.flatMap((l) => (l.kind === "text" && l.slot ? [l.slot] : []));
  const picks = slots.flatMap((sl) => (sl.choice ? [sl.choice.field] : []));
  if (new Set(picks).size !== picks.length || picks.some((f) => slots.some((sl) => sl.field === f))) throw new Error("Existem campos de personalização repetidos no projeto.");
  // A text deleted in the studio releases the image that followed it.
  const texts = new Set(layers.filter((l) => l.kind === "text").map((l) => l.id));
  for (const l of layers) if (l.kind === "image" && l.pushedBy !== undefined && !texts.has(l.pushedBy)) delete l.pushedBy;
  return { version: PROJECT_VERSION, name: string(p.name, 150), width: number(p.width, 300, 8000), height: number(p.height, 300, 8000), dpi: number(p.dpi, 72, 600), background: p.background === null ? null : color(p.background), layers, fonts, reference: p.reference === null ? null : imageAsset(p.reference) };
}

export function parseProjectFile(text: string): PrintProject {
  if (new TextEncoder().encode(text).length > MAX_PROJECT_BYTES) throw new Error("O projeto deve ter no máximo 32 MB.");
  let value: unknown;
  try { value = JSON.parse(text); } catch { throw new Error("Não foi possível ler o projeto. Escolha um arquivo .origens.json."); }
  return parseProject(value);
}

export function projectFileName(name: string): string {
  return name.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "minha-estampa";
}

/** Scale all positions and type together when changing print dimensions. */
export function resizeProject(project: PrintProject, width: number, height: number): PrintProject {
  const scale = Math.min(width / project.width, height / project.height);
  return { ...project, width, height, layers: project.layers.map((l) => l.kind === "text" ? { ...l, x: l.x * scale, y: l.y * scale, fontSize: l.fontSize * scale, letterSpacing: l.letterSpacing * scale, ...(l.maxWidth === undefined ? {} : { maxWidth: l.maxWidth * scale }), ...(l.boxWidth === undefined ? {} : { boxWidth: l.boxWidth * scale }), ...(l.arc === undefined ? {} : { arc: l.arc * scale }), ...(l.stroke === undefined ? {} : { stroke: l.stroke * scale }), ...(l.underline === undefined ? {} : { underline: { ...l.underline, width: l.underline.width * scale, gap: l.underline.gap * scale, extension: l.underline.extension * scale, circle: l.underline.circle * scale } }) } : { ...l, x: l.x * scale, y: l.y * scale, width: l.width * scale }) };
}

import { BUILTIN_FONTS, type ImageLayer, type MapSpec, type PrintLayer, type PrintProject, type TextLayer, type Underline } from "./model";
import { loadMaps, type MapData } from "./maps";
import { pdfFontCharacterError } from "./pdf-fonts";

export type LayerBounds = { id: string; x: number; y: number; width: number; height: number };
export type RenderResources = { families: Map<string, string>; images: Map<string, HTMLImageElement>; /** Present when the project has a map layer: the states it draws. */ maps?: MapData };
/** The state a map layer draws: the one in its answer ("Nome/UF" or "/UF"), or the slot's example while nobody has answered; null for an empty answer. */
export const mapState = (map: MapSpec): string | null => /\/([A-Z]{2})$/.exec(map.city ?? map.slot.example)?.[1] ?? null;
/** The states the project's map layers draw, so the resources load only those files. */
export const mapStates = (project: PrintProject): string[] => project.layers.flatMap((l) => (l.kind === "image" && l.visible && l.map ? mapState(l.map) ?? [] : []));
const loadedFonts = new Map<string, { dataUrl: string; weight: number; face: FontFace }>();
const loadedImages = new Map<string, { dataUrl: string; image: Promise<HTMLImageElement> }>();

export function loadImage(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Não foi possível abrir a imagem. Tente um PNG, JPG ou WebP válido."));
    image.src = dataUrl;
  });
}

export async function loadResources(project: PrintProject): Promise<RenderResources> {
  const style = getComputedStyle(document.documentElement);
  const families = new Map<string, string>([
    ["hanken", style.getPropertyValue("--font-body").trim() || "sans-serif"],
    ["big-shoulders", style.getPropertyValue("--font-display").trim() || "sans-serif"],
    ["bodoni", style.getPropertyValue("--font-serif").trim() || "serif"],
  ]);
  await document.fonts.ready;
  for (const [id, loaded] of loadedFonts) {
    if (!project.fonts.some((font) => font.id === id && font.dataUrl === loaded.dataUrl && (font.weight ?? 400) === loaded.weight)) {
      document.fonts.delete(loaded.face);
      loadedFonts.delete(id);
    }
  }
  await Promise.all(project.fonts.map(async (font) => {
    if (!loadedFonts.has(font.id)) {
      const face = new FontFace(font.id, `url(${font.dataUrl})`, { weight: String(font.weight ?? 400) });
      try { await face.load(); } catch { throw new Error(`A fonte “${font.name}” não abriu. Envie um arquivo TTF, OTF, WOFF ou WOFF2 válido.`); }
      document.fonts.add(face);
      loadedFonts.set(font.id, { dataUrl: font.dataUrl, weight: font.weight ?? 400, face });
    }
    families.set(font.id, `"${font.id}"`);
  }));
  await Promise.all(BUILTIN_FONTS.map((font) => document.fonts.load(`400 20px ${families.get(font.id)}`)));
  const images = new Map<string, HTMLImageElement>();
  for (const id of loadedImages.keys()) if (!project.layers.some((l) => l.id === id && l.kind === "image")) loadedImages.delete(id);
  // A map layer is drawn from the map data; its picture only gives the box its proportions and is never loaded.
  await Promise.all(project.layers.filter((layer): layer is ImageLayer => layer.kind === "image" && !layer.map).map(async (layer) => {
    if (loadedImages.get(layer.id)?.dataUrl !== layer.asset.dataUrl) loadedImages.set(layer.id, { dataUrl: layer.asset.dataUrl, image: loadImage(layer.asset.dataUrl) });
    const img = await loadedImages.get(layer.id)!.image;
    if (img.naturalWidth !== layer.asset.width || img.naturalHeight !== layer.asset.height) throw new Error(`As dimensões de “${layer.asset.name}” não correspondem à imagem.`);
    images.set(layer.id, img);
  }));
  const states = mapStates(project);
  return { families, images, ...(states.length ? { maps: await loadMaps(states) } : {}) };
}

/** The lines of a layer with a `lead` (see `TextLayer.lead`), measured with the context's font as it is set: the layer's own, at its nominal size. */
function leadLines(context: CanvasRenderingContext2D, layer: TextLayer): string[] {
  const words = layer.text.split(/\s+/).filter(Boolean);
  const lead = Math.trunc(layer.lead ?? 0);
  if (!layer.boxWidth || lead < 1 || words.length <= lead) return layer.text.split("\n");
  const width = (text: string) => context.measureText(text).width;
  const all = words.join(" ");
  if (width(all) <= layer.boxWidth) return [all];
  const opener = words.slice(0, lead).join(" ");
  const name = words.slice(lead);
  // A name that fits alone goes below its opener; one that does not is split in two (a single word cannot be: it shrinks to fit).
  if (name.length < 2 || width(name.join(" ")) <= layer.boxWidth) return [opener, name.join(" ")];
  let best = 1;
  let gap = Infinity;
  for (let i = 1; i < name.length; i++) {
    const diff = Math.abs(width(`${opener} ${name.slice(0, i).join(" ")}`) - width(name.slice(i).join(" ")));
    if (diff < gap) { gap = diff; best = i; }
  }
  return [`${opener} ${name.slice(0, best).join(" ")}`, name.slice(best).join(" ")];
}

/** Sets the context's font for a layer and returns the size it is drawn at (smaller than its own when the widest line is wider than the box) and its lines. */
function setTextStyle(context: CanvasRenderingContext2D, layer: TextLayer, resources: RenderResources): { fontSize: number; lines: string[] } {
  const family = resources.families.get(layer.fontId);
  if (!family) throw new Error("Uma fonte da composição não foi carregada.");
  context.font = `${layer.weight} ${layer.fontSize}px ${family}`;
  context.fillStyle = layer.color;
  context.strokeStyle = layer.color;
  context.lineJoin = "round";
  context.textBaseline = "alphabetic";
  context.textAlign = "left";
  context.letterSpacing = `${layer.letterSpacing}px`;
  context.fontKerning = "normal";
  const lines = leadLines(context, layer);
  const fit = layer.boxWidth ?? layer.maxWidth;
  if (fit) {
    const width = Math.max(...lines.map((line) => context.measureText(line).width));
    if (width > fit) {
      const ratio = fit / width;
      context.font = `${layer.weight} ${layer.fontSize * ratio}px ${family}`;
      context.letterSpacing = `${layer.letterSpacing * ratio}px`;
      return { fontSize: layer.fontSize * ratio, lines };
    }
  }
  return { fontSize: layer.fontSize, lines };
}

/** Distance from the layer top to the first baseline. A fixed box anchors on the cap height, so accents never move a locked composition, and a shrunk line keeps its vertical centre. */
function firstAscent(context: CanvasRenderingContext2D, layer: TextLayer, lines: string[], fontSize: number) {
  if (layer.boxWidth) {
    const cap = context.measureText("H").actualBoundingBoxAscent;
    return (cap * layer.fontSize / fontSize + cap) / 2;
  }
  return Math.max(...lines.map((line) => context.measureText(line || " ").actualBoundingBoxAscent), fontSize * 0.72);
}

export function measureLayer(context: CanvasRenderingContext2D, layer: PrintLayer, resources: RenderResources): LayerBounds {
  if (layer.kind === "image") return { id: layer.id, x: layer.x, y: layer.y, width: layer.width, height: layer.width * layer.asset.height / layer.asset.width };
  const { fontSize, lines } = setTextStyle(context, layer, resources);
  const metrics = lines.map((line) => context.measureText(line || " "));
  const ascent = firstAscent(context, layer, lines, fontSize);
  const descent = Math.max(0, ...metrics.map((m) => m.actualBoundingBoxDescent));
  const width = layer.boxWidth ?? Math.max(40, ...metrics.map((m) => m.width));
  // An arch drops its ends by the sagitta of the drawn arc; the box is an approximation used for selection only.
  const sagitta = layer.arc ? layer.arc * (1 - Math.cos(Math.min(Math.PI / 2, Math.max(...metrics.map((m) => m.width)) / layer.arc / 2))) : 0;
  const height = Math.max(fontSize, ascent + descent + (lines.length - 1) * fontSize * layer.lineHeight) + sagitta;
  return { id: layer.id, x: layer.x, y: layer.y, width, height };
}

/** Height added by a text layer's lines after the first, at the size it is drawn. */
function extraLinesHeight(context: CanvasRenderingContext2D, layer: TextLayer, resources: RenderResources) {
  const { fontSize, lines } = setTextStyle(context, layer, resources);
  return lines.length > 1 ? (lines.length - 1) * fontSize * layer.lineHeight : 0;
}

/** The widest drawn line of each group of block-centred layers (`TextLayer.blockCenter`), at the size each layer is drawn. */
function blockWidths(context: CanvasRenderingContext2D, project: PrintProject, resources: RenderResources) {
  const widths = new Map<string, number>();
  for (const layer of project.layers) {
    if (layer.kind !== "text" || !layer.visible || !layer.blockCenter || !layer.groupId) continue;
    const { lines } = setTextStyle(context, layer, resources);
    const width = Math.max(0, ...lines.map((line) => context.measureText(line).width));
    widths.set(layer.groupId, Math.max(widths.get(layer.groupId) ?? 0, width));
  }
  return widths;
}

/**
 * The customer's state with every municipality outlined and none marked (the final art, with the customer's municipality, is made by the team
 * after the order). The state is fitted into the layer's box, centred across it and against its top, where the Origem sets its map under the text.
 * An empty answer, or a state the map data does not have, draws nothing.
 */
function paintMap(context: CanvasRenderingContext2D, map: MapSpec, box: LayerBounds, maps: MapData | undefined) {
  const uf = mapState(map);
  const state = uf ? maps?.[uf] : undefined;
  if (!state) return;
  const fit = Math.min(box.width / state.w, box.height / state.h);
  const [x0, y0] = [box.x + (box.width - state.w * fit) / 2, box.y];
  context.save();
  context.lineJoin = "round";
  context.lineWidth = map.stroke;
  context.strokeStyle = map.ink;
  context.beginPath();
  for (const ring of state.rings) {
    context.moveTo(x0 + ring[0] * fit, y0 + ring[1] * fit);
    for (let i = 2; i < ring.length; i += 2) context.lineTo(x0 + ring[i] * fit, y0 + ring[i + 1] * fit);
    context.closePath();
  }
  context.stroke();
  context.restore();
}

function drawText(context: CanvasRenderingContext2D, text: string, x: number, y: number, stroke: number) {
  if (stroke > 0) { context.lineWidth = stroke; context.strokeText(text, x, y); }
  context.fillText(text, x, y);
}

/** The rule of `TextLayer.underline`: from where the line's name starts (after the skipped words) to where it ends plus the extension, with a dot at the right end. */
function paintUnderline(context: CanvasRenderingContext2D, underline: Underline, line: string, x: number, width: number, baseline: number, before: number) {
  const words = line.trim().split(/\s+/);
  const skip = Math.max(0, (underline.skip ?? 0) - before); // words skipped on the lines above count: a name set on its own line is underlined whole
  if (!line.trim() || words.length <= skip) return; // nothing after the skipped words: nothing to underline
  const start = x + (skip ? context.measureText(`${words.slice(0, skip).join(" ")} `).width : 0);
  const y = baseline + underline.gap;
  const end = x + width + underline.extension;
  context.save();
  context.strokeStyle = underline.color;
  context.fillStyle = underline.color;
  context.lineWidth = underline.width;
  context.beginPath();
  context.moveTo(start, y);
  context.lineTo(end, y);
  context.stroke();
  if (underline.circle > 0) {
    context.beginPath();
    context.arc(end, y, underline.circle, 0, Math.PI * 2);
    context.fill();
  }
  context.restore();
}

/** One line along an upward arch centred on `cx`; `baseline` is the baseline at the apex. Kerning pairs are not applied between letters. */
function paintArc(context: CanvasRenderingContext2D, line: string, cx: number, baseline: number, radius: number, stroke: number) {
  const spacing = parseFloat(context.letterSpacing) || 0;
  context.letterSpacing = "0px";
  const letters = [...line].map((char) => ({ char, width: context.measureText(char).width }));
  const total = letters.reduce((sum, l) => sum + l.width, 0) + spacing * Math.max(0, letters.length - 1);
  let along = -total / 2;
  for (const { char, width } of letters) {
    context.save();
    context.translate(cx, baseline + radius);
    context.rotate((along + width / 2) / radius);
    drawText(context, char, -width / 2, -radius, stroke);
    context.restore();
    along += width + spacing;
  }
}

/** The exact same painter is used by the interactive preview and full-resolution PNG. */
export function paintProject(canvas: HTMLCanvasElement, project: PrintProject, resources: RenderResources, width: number): LayerBounds[] {
  for (const layer of project.layers) {
    if (layer.kind !== "text" || !layer.visible) continue;
    const error = pdfFontCharacterError(layer.fontId, layer.text);
    if (error) throw new Error(error);
  }
  canvas.width = Math.round(width);
  canvas.height = Math.round(width * project.height / project.width);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Seu navegador não conseguiu criar a imagem.");
  context.scale(canvas.width / project.width, canvas.height / project.height);
  if (project.background) { context.fillStyle = project.background; context.fillRect(0, 0, project.width, project.height); }
  const bounds: LayerBounds[] = [];
  const blocks = blockWidths(context, project, resources);
  for (const entry of project.layers) {
    if (!entry.visible) continue;
    const pusher = entry.kind === "image" && entry.pushedBy ? project.layers.find((l) => l.id === entry.pushedBy && l.kind === "text" && l.visible) : undefined;
    const layer = pusher?.kind === "text" ? { ...entry, y: entry.y + extraLinesHeight(context, pusher, resources) } : entry;
    const box = measureLayer(context, layer, resources);
    bounds.push(box);
    if (layer.kind === "image" && layer.map) {
      paintMap(context, layer.map, box, resources.maps);
    } else if (layer.kind === "image") {
      const img = resources.images.get(layer.id);
      if (!img) throw new Error(`A imagem “${layer.name}” não foi carregada.`);
      context.drawImage(img, layer.x, layer.y, box.width, box.height);
    } else {
      const { fontSize, lines } = setTextStyle(context, layer, resources);
      const ascent = firstAscent(context, layer, lines, fontSize);
      const stroke = (layer.stroke ?? 0) * fontSize / layer.fontSize;
      if (layer.arc) {
        // Extra lines go below on tighter concentric arcs; the first line keeps the single-line baseline.
        const step = fontSize * layer.lineHeight;
        lines.forEach((line, index) => {
          const down = index * step;
          paintArc(context, line, layer.x + box.width / 2, layer.y + ascent + down, Math.max(100, layer.arc! - down), stroke);
        });
        continue;
      }
      // A block-centred stack: every line starts where the widest line of the group starts when that line is centred in the box.
      const blockShift = layer.blockCenter && layer.groupId && layer.boxWidth && layer.align === "left" ? Math.max(0, (layer.boxWidth - (blocks.get(layer.groupId) ?? 0)) / 2) : 0;
      lines.forEach((line, index) => {
        const lineWidth = context.measureText(line).width;
        const offset = layer.align === "center" ? (box.width - lineWidth) / 2 : layer.align === "right" ? box.width - lineWidth : blockShift;
        const baseline = layer.y + ascent + index * fontSize * layer.lineHeight;
        drawText(context, line, layer.x + offset, baseline, stroke);
        if (layer.underline && index === lines.length - 1) paintUnderline(context, layer.underline, line, layer.x + offset, lineWidth, baseline, lines.slice(0, index).join(" ").split(/\s+/).filter(Boolean).length);
      });
    }
  }
  return bounds;
}

export async function exportPng(project: PrintProject): Promise<Blob> {
  const resources = await loadResources(project);
  const canvas = document.createElement("canvas");
  try {
    paintProject(canvas, project, resources, project.width);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((result) => result ? resolve(result) : reject(new Error("Não foi possível preparar a imagem. Tente salvar novamente.")), "image/png"));
  } finally { canvas.width = 0; canvas.height = 0; }
}

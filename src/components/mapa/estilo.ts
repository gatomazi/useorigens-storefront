import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from "maplibre-gl";
import type { RegionSlug } from "@/lib/geo/regions";
import { REGION_THEME } from "@/lib/theme/region-theme";

/**
 * Everything MapLibre-specific about how the map LOOKS: the style (no base map, only our own shapes), the layers and the zoom thresholds.
 * The data (data/geo/mapa-ufs.json, mapa-divisas-<region>.json, /api/mapa/<region>) knows nothing about it, so another renderer only replaces
 * this file and the component.
 *
 * The zoom story, from far to near:
 *   below ~4.4   only the states: the region's colour where the store has designs, pale where it has none, each with its name and count.
 *   from ~4.4    the borders between the municipalities fade in over the state (they arrive after the first paint, see MapaCidades).
 *   ~4.7 – 6.0   the cities replace the labels (a very short crossfade): clusters with their count, then single cities (one dot per city).
 *   from ~6.0    the state turns to paper so the cities, their names and the municipal borders are the picture.
 * Thresholds are the tuned values from the prototype review; change them here only. The swap is deliberately a short band: on a phone the map
 * rests at ~4.65 (the whole Sul) and ~4.9 (one state, after a tap), on a desktop at 5.4+, so neither resting view sits in the crossfade.
 *
 * Colours: the region's own (src/lib/theme/region-theme.ts is the only place a regional hex lives). MapLibre cannot read CSS variables, so the
 * style takes the palette as values; `paletaDaRegiao` derives every tone from the theme (primary, accent and the warm hero wash).
 */
export type Paleta = {
  /** The region's main colour: the state with designs, the dots close up, the selection ring. */
  primaria: string;
  /** The region's accent: lines and dots on top of the main colour. Never text on a light ground (it does not pass AA there). */
  destaque: string;
  /** Outside the states (sea, other countries): the warm wash of the region's hero, not a grey. */
  chao: string;
  /** The state with designs once it is the picture (close up): near white, warm. */
  terra: string;
  /** A state without designs: its fill, outline and label. */
  foraTerra: string;
  foraLinha: string;
  foraTexto: string;
  /** Municipal borders once the state is paper: the main colour, softened to a hairline. */
  divisa: string;
};

const hex = (rgb: readonly number[]) => `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`;
const rgbDe = (cor: string) => [1, 3, 5].map((i) => Number.parseInt(cor.slice(i, i + 2), 16));
/** `t` = how much of `b` goes into `a`. */
const mistura = (a: string, b: string, t: number) => {
  const [ra, rb] = [rgbDe(a), rgbDe(b)];
  return hex(ra.map((c, i) => c * (1 - t) + rb[i] * t));
};

export function paletaDaRegiao(region: RegionSlug): Paleta {
  const tema = REGION_THEME[region];
  const chao = hex(tema.heroWash.split(" ").map(Number));
  const terra = mistura(chao, "#ffffff", 0.72);
  return {
    primaria: tema.primary,
    destaque: tema.accent,
    chao,
    terra,
    foraTerra: mistura(chao, "#ffffff", 0.4),
    foraLinha: mistura(chao, "#000000", 0.2),
    foraTexto: mistura(chao, "#000000", 0.55),
    divisa: mistura(tema.primary, terra, 0.55),
  };
}

const TINTA = "#000000";
const BRANCO = "#ffffff";
export const FONTE = ["OpenSans-Semibold"];

export const FONTE_ORIGEM = (origin: string) => `${origin}/mapa/fonts/{fontstack}/{range}.pbf`;

export function estiloBase(origin: string, p: Paleta): StyleSpecification {
  return { version: 8, glyphs: FONTE_ORIGEM(origin), sources: {}, layers: [{ id: "fundo", type: "background", paint: { "background-color": p.chao } }] };
}

const temCidades: ExpressionSpecification = [">", ["get", "c"], 0];
const semCidades: ExpressionSpecification = ["==", ["get", "c"], 0];
const naoAgrupada: ExpressionSpecification = ["!", ["has", "point_count"]];
const porZoom = (...stops: (number | string | ExpressionSpecification)[]): ExpressionSpecification => ["interpolate", ["linear"], ["zoom"], ...stops];

/** Cities exist from this zoom on. A layer faded to opacity 0 would still be hit by a tap, so they also leave the layer list (minzoom). */
const CIDADES_DE = 4.72;
/** The municipal borders start a little earlier, so the first view of the region already shows the texture of its municipalities. */
const DIVISAS_DE = 4.4;
/**
 * Where the state stops being the region's colour and becomes paper. The dots and borders change sides of the contrast inside this band. It is
 * short on purpose: halfway through it the state is a flat grey-green, and the views the map RESTS at (the whole region at 5.4 on a desktop and 4.7
 * on a phone, one state at 6.2 – 6.9 on a desktop) must fall on one side of it, never inside.
 */
const DE = 5.6;
const ATE = 6.0;
/** Dots and cluster numbers switch colour here (the middle of the band, where the state is half faded). */
const VIRA = 5.8;

export const SEM_SELECAO: ExpressionSpecification = ["==", ["get", "uf"], ""];
export const CIDADE_SEM_SELECAO: ExpressionSpecification = ["all", naoAgrupada, ["==", ["get", "s"], ""]];

export function camadas(p: Paleta): LayerSpecification[] {
  // On the state's colour the accent reads; once the state is paper, the main colour does.
  const sobreTerra = porZoom(DE, p.destaque, ATE, p.primaria);
  const ponto = porZoom(VIRA - 0.1, p.destaque, VIRA + 0.1, p.primaria);
  return [
    { id: "uf-sem", type: "fill", source: "ufs", filter: semCidades, paint: { "fill-color": p.foraTerra } },
    { id: "uf-com", type: "fill", source: "ufs", filter: temCidades, paint: { "fill-color": porZoom(DE, p.primaria, ATE, p.terra) } },
    {
      // Below the state outlines and above the fill. Starts empty; the data is set once the map has drawn its first frame.
      id: "divisas",
      type: "line",
      source: "divisas",
      minzoom: DIVISAS_DE,
      layout: { "line-join": "round" },
      paint: {
        // Gold on the state's colour, then the DARK main colour as the state passes through its half-faded grey (where a softened line would be
        // the same tone as the ground and vanish), then the soft hairline on paper.
        "line-color": porZoom(DE, p.destaque, VIRA - 0.1, p.destaque, VIRA + 0.1, p.primaria, ATE, p.divisa),
        "line-width": porZoom(4.5, 0.5, 8, 0.9, 11, 1.3),
        "line-opacity": porZoom(DIVISAS_DE, 0, 4.7, 0.45, DE, 0.55, ATE, 1),
      },
    },
    { id: "uf-linha-sem", type: "line", source: "ufs", filter: semCidades, paint: { "line-color": p.foraLinha, "line-width": porZoom(2, 0.5, 8, 1.2) } },
    { id: "uf-linha-com", type: "line", source: "ufs", filter: temCidades, paint: { "line-color": sobreTerra, "line-width": porZoom(2, 0.6, 8, 1.6) } },
    { id: "uf-selecao", type: "line", source: "ufs", filter: SEM_SELECAO, paint: { "line-color": sobreTerra, "line-width": 3.5 } },
    {
      id: "uf-rotulo-com",
      type: "symbol",
      source: "ufs-rotulos",
      filter: temCidades,
      layout: {
        "text-field": ["format", ["get", "uf"], { "font-scale": 1.5 }, "\n", {}, ["get", "sub"], { "font-scale": 0.8 }],
        "text-font": FONTE,
        "text-size": 14,
        "text-line-height": 1.2,
        "text-allow-overlap": true,
      },
      // The halo keeps the label legible over the municipal borders behind it.
      paint: { "text-color": BRANCO, "text-halo-color": p.primaria, "text-halo-width": 1.2, "text-opacity": porZoom(4.72, 1, 4.82, 0) },
    },
    {
      id: "uf-rotulo-sem",
      type: "symbol",
      source: "ufs-rotulos",
      filter: semCidades,
      layout: { "text-field": ["get", "uf"], "text-font": FONTE, "text-size": 12, "symbol-sort-key": ["get", "ordem"] },
      paint: { "text-color": p.foraTexto, "text-opacity": porZoom(5.5, 1, 6.5, 0) },
    },
    {
      id: "agrupamento",
      minzoom: CIDADES_DE,
      type: "circle",
      source: "cidades",
      filter: ["has", "point_count"],
      paint: {
        "circle-color": ponto,
        "circle-stroke-color": BRANCO,
        "circle-stroke-width": 2,
        "circle-radius": ["step", ["get", "point_count"], 14, 10, 18, 40, 23, 150, 29],
        "circle-opacity": porZoom(CIDADES_DE, 0, 4.86, 1),
        "circle-stroke-opacity": porZoom(CIDADES_DE, 0, 4.86, 1),
      },
    },
    {
      id: "agrupamento-n",
      minzoom: CIDADES_DE,
      type: "symbol",
      source: "cidades",
      filter: ["has", "point_count"],
      layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": FONTE, "text-size": 12, "text-allow-overlap": true },
      // Black on the accent, white on the main colour: a step, because a blend of the two would sit at about the grey of the circle in between.
      paint: { "text-color": ["step", ["zoom"], TINTA, VIRA, BRANCO], "text-opacity": porZoom(CIDADES_DE, 0, 4.86, 1) },
    },
    {
      id: "cidade",
      minzoom: CIDADES_DE,
      type: "circle",
      source: "cidades",
      filter: naoAgrupada,
      paint: {
        "circle-color": ponto,
        "circle-stroke-color": BRANCO,
        "circle-stroke-width": 1.75,
        "circle-radius": porZoom(5, 4, 10, 8),
      },
    },
    {
      id: "cidade-selecao",
      minzoom: CIDADES_DE,
      type: "circle",
      source: "cidades",
      filter: CIDADE_SEM_SELECAO,
      paint: { "circle-color": p.destaque, "circle-stroke-color": p.primaria, "circle-stroke-width": 3, "circle-radius": porZoom(5, 5.5, 10, 10) },
    },
    {
      id: "cidade-nome",
      type: "symbol",
      source: "cidades",
      minzoom: 7,
      filter: naoAgrupada,
      layout: {
        "text-field": ["get", "n"],
        "text-font": FONTE,
        "text-size": 12,
        "text-anchor": "top",
        "text-offset": [0, 0.9],
        "text-max-width": 8,
        // Collisions drop labels; the curated showcase (src/lib/site.ts) wins them over the rest (d = 1 is the first of the list).
        "symbol-sort-key": ["case", [">", ["get", "d"], 0], ["get", "d"], 999],
      },
      paint: { "text-color": TINTA, "text-halo-color": p.terra, "text-halo-width": 1.6 },
    },
  ];
}

/** What a tap can pick, topmost first: a cluster or a city beats the state under it. */
export const CAMADAS_TOCAVEIS = ["cidade", "agrupamento", "uf-com", "uf-sem"];

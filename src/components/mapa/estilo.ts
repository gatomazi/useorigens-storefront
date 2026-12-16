import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from "maplibre-gl";

/**
 * Everything MapLibre-specific about how the map LOOKS: the style (no base map, only our own shapes), the layers and the zoom thresholds.
 * The data (data/geo/mapa-ufs.json, /api/mapa/<region>) knows nothing about it, so another renderer only replaces this file and the component.
 *
 * The zoom story, from far to near:
 *   below ~4.7   only the states: black where the store has designs, pale where it has none, each with its name and count.
 *   ~4.7 – 6.8   the cities replace the labels (a very short crossfade): clusters with their count, then single cities (one dot per city).
 *   from ~6.8    the state fades to paper so the cities and their names are the picture.
 * Thresholds are the tuned values from the prototype review; change them here only. The swap is deliberately a short band: on a phone the map
 * rests at ~4.65 (the whole Sul) and ~4.9 (one state, after a tap), on a desktop at 5.4+, so neither resting view sits in the crossfade.
 */
export const INK = "#000000";
export const PAPER = "#f2f2f0";
export const GROUND = "#e5e5e5";
const OFF_FILL = "#ecece9";
const OFF_LINE = "#b4b4ae";
const OFF_TEXT = "#8a8a83";
export const FONTE = ["OpenSans-Semibold"];

export const FONTE_ORIGEM = (origin: string) => `${origin}/mapa/fonts/{fontstack}/{range}.pbf`;

export function estiloBase(origin: string): StyleSpecification {
  return { version: 8, glyphs: FONTE_ORIGEM(origin), sources: {}, layers: [{ id: "fundo", type: "background", paint: { "background-color": GROUND } }] };
}

const temCidades: ExpressionSpecification = [">", ["get", "c"], 0];
const semCidades: ExpressionSpecification = ["==", ["get", "c"], 0];
const naoAgrupada: ExpressionSpecification = ["!", ["has", "point_count"]];
const porZoom = (...stops: (number | string | ExpressionSpecification)[]): ExpressionSpecification => ["interpolate", ["linear"], ["zoom"], ...stops];

/** Cities exist from this zoom on. A layer faded to opacity 0 would still be hit by a tap, so they also leave the layer list (minzoom). */
const CIDADES_DE = 4.72;

export const SEM_SELECAO: ExpressionSpecification = ["==", ["get", "uf"], ""];
export const CIDADE_SEM_SELECAO: ExpressionSpecification = ["all", naoAgrupada, ["==", ["get", "s"], ""]];

export const CAMADAS: LayerSpecification[] = [
  { id: "uf-sem", type: "fill", source: "ufs", filter: semCidades, paint: { "fill-color": OFF_FILL } },
  { id: "uf-com", type: "fill", source: "ufs", filter: temCidades, paint: { "fill-color": INK, "fill-opacity": porZoom(5.6, 0.92, 6.8, 0.07) } },
  { id: "uf-linha-sem", type: "line", source: "ufs", filter: semCidades, paint: { "line-color": OFF_LINE, "line-width": porZoom(2, 0.5, 8, 1.2) } },
  { id: "uf-linha-com", type: "line", source: "ufs", filter: temCidades, paint: { "line-color": porZoom(5.6, "#ffffff", 6.8, INK), "line-width": porZoom(2, 0.6, 8, 1.6) } },
  { id: "uf-selecao", type: "line", source: "ufs", filter: SEM_SELECAO, paint: { "line-color": porZoom(5.6, "#ffffff", 6.8, INK), "line-width": 3.5 } },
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
    paint: { "text-color": "#ffffff", "text-opacity": porZoom(4.72, 1, 4.82, 0) },
  },
  {
    id: "uf-rotulo-sem",
    type: "symbol",
    source: "ufs-rotulos",
    filter: semCidades,
    layout: { "text-field": ["get", "uf"], "text-font": FONTE, "text-size": 12, "symbol-sort-key": ["get", "ordem"] },
    paint: { "text-color": OFF_TEXT, "text-opacity": porZoom(5.5, 1, 6.5, 0) },
  },
  {
    id: "agrupamento",
    minzoom: CIDADES_DE,
    type: "circle",
    source: "cidades",
    filter: ["has", "point_count"],
    paint: {
      "circle-color": PAPER,
      "circle-stroke-color": INK,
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
    paint: { "text-color": INK, "text-opacity": porZoom(CIDADES_DE, 0, 4.86, 1) },
  },
  {
    id: "cidade",
    minzoom: CIDADES_DE,
    type: "circle",
    source: "cidades",
    filter: naoAgrupada,
    paint: {
      "circle-color": PAPER,
      "circle-stroke-color": INK,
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
    paint: { "circle-color": INK, "circle-stroke-color": PAPER, "circle-stroke-width": 3, "circle-radius": porZoom(5, 5.5, 10, 10) },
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
    paint: { "text-color": INK, "text-halo-color": PAPER, "text-halo-width": 1.6 },
  },
];

/** What a tap can pick, topmost first: a cluster or a city beats the state under it. */
export const CAMADAS_TOCAVEIS = ["cidade", "agrupamento", "uf-com", "uf-sem"];

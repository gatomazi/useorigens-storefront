import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from "maplibre-gl";
import { REGION_SLUGS, type RegionSlug } from "@/lib/geo/regions";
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
 * Colours: each region keeps its own (src/lib/theme/region-theme.ts is the only place a regional hex lives): the olive of the Sul, the petrol of the
 * Norte, the terracotta of the Centro-Oeste. Colour identifies the region, so every shape and dot reads its region from its `r` property (`match`), and
 * the ground, the states without designs and the paper are shared. MapLibre cannot read CSS variables, so the style takes the palette as values;
 * `paletaDoMapa` derives every tone from the themes.
 */
export type CoresDaRegiao = {
  /** The region's main colour: its states with designs, the dots close up, the selection ring. */
  primaria: string;
  /** The region's accent: lines and dots on top of the main colour. Never text on a light ground (it does not pass AA there). */
  destaque: string;
  /** Municipal borders once the state is paper: the main colour, softened to a hairline. */
  divisa: string;
};

export type Paleta = {
  /** Outside the states (sea, other countries): the warm wash of the heroes, blended, not a grey and not any one region's. */
  chao: string;
  /** A state with designs once it is the picture (close up): near white, warm. */
  terra: string;
  /** A state without designs: its fill, outline and label. */
  foraTerra: string;
  foraLinha: string;
  foraTexto: string;
  regioes: Readonly<Record<RegionSlug, CoresDaRegiao>>;
};

const hex = (rgb: readonly number[]) => `#${rgb.map((c) => Math.round(c).toString(16).padStart(2, "0")).join("")}`;
const rgbDe = (cor: string) => [1, 3, 5].map((i) => Number.parseInt(cor.slice(i, i + 2), 16));
/** `t` = how much of `b` goes into `a`. */
const mistura = (a: string, b: string, t: number) => {
  const [ra, rb] = [rgbDe(a), rgbDe(b)];
  return hex(ra.map((c, i) => c * (1 - t) + rb[i] * t));
};

/**
 * The ground is the average of the hero washes of the regions ON the map (all three are a light warm cream): a map of the Sul alone has the Sul's own
 * wash, and with several regions no one region's tone is the ground. The colours of ALL regions are in the palette: the layers exist for each.
 */
export function paletaDoMapa(naMapa: readonly RegionSlug[] = REGION_SLUGS): Paleta {
  const washes = naMapa.map((r) => REGION_THEME[r].heroWash.split(" ").map(Number));
  const chao = hex([0, 1, 2].map((i) => washes.reduce((soma, w) => soma + w[i], 0) / washes.length));
  const terra = mistura(chao, "#ffffff", 0.72);
  const regioes = Object.fromEntries(
    REGION_SLUGS.map((r) => [r, { primaria: REGION_THEME[r].primary, destaque: REGION_THEME[r].accent, divisa: mistura(REGION_THEME[r].primary, terra, 0.55) }]),
  ) as Record<RegionSlug, CoresDaRegiao>;
  return { chao, terra, foraTerra: mistura(chao, "#ffffff", 0.4), foraLinha: mistura(chao, "#000000", 0.2), foraTexto: mistura(chao, "#000000", 0.55), regioes };
}

const TINTA = "#000000";
const BRANCO = "#ffffff";
export const FONTE = ["OpenSans-Semibold"];

export const FONTE_ORIGEM = (origin: string) => `${origin}/mapa/fonts/{fontstack}/{range}.pbf`;

export function estiloBase(origin: string, p: Paleta): StyleSpecification {
  return { version: 8, glyphs: FONTE_ORIGEM(origin), sources: {}, layers: [{ id: "fundo", type: "background", paint: { "background-color": p.chao } }] };
}

/** Cities of each region a cluster holds, so a cluster takes the colour of the region most of its cities belong to. */
export const CONTAGEM_POR_REGIAO = {
  n_sul: ["+", ["case", ["==", ["get", "r"], "sul"], 1, 0]],
  n_norte: ["+", ["case", ["==", ["get", "r"], "norte"], 1, 0]],
  n_co: ["+", ["case", ["==", ["get", "r"], "centro-oeste"], 1, 0]],
} as const;
const regiaoDoAgrupamento: ExpressionSpecification = [
  "case",
  [">=", ["get", "n_sul"], ["max", ["get", "n_norte"], ["get", "n_co"]]],
  "sul",
  [">=", ["get", "n_norte"], ["get", "n_co"]],
  "norte",
  "centro-oeste",
];
/**
 * One of the region's colours, picked by the `r` property of the shape or dot (or by `regiao`, an expression that answers a region). ONLY for paint
 * that does not change with the zoom: MapLibre evaluates a colour that depends on both the zoom and a property at whole zoom levels (5, 6, ...) and
 * blends between them, which turns the short fade to paper (DE – ATE) into a slow one. The colours that fade are one layer per region instead.
 */
const daRegiao = (p: Paleta, campo: keyof CoresDaRegiao, regiao: ExpressionSpecification = ["get", "r"]): ExpressionSpecification => [
  "match",
  regiao,
  "norte",
  p.regioes.norte[campo],
  "centro-oeste",
  p.regioes["centro-oeste"][campo],
  p.regioes.sul[campo],
];
const ehRegiao = (r: RegionSlug, regiao: ExpressionSpecification = ["get", "r"]): ExpressionSpecification => ["==", regiao, r];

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
/**
 * Far out, with the three regions in view, a state's label is only its initials: two lines (initials + count) do not fit between neighbours that close
 * (PR, SC and RS on a phone). From this zoom on there is room for the count too.
 */
const ROTULO_CONTAGEM_DE = 3.6;
/** A tiny state (the Federal District) has no label until there is room for it: farther out its anchor escapes the collision with the big neighbour's label and prints over it. */
const ROTULO_PEQUENO_DE = 4.2;
/**
 * The closest a tapped state is framed from: the cities exist from 4.72 (and are fully drawn from 4.86), but a state as big as Amazonas, fitted on a
 * phone, would be framed at ~3.8 and show no city at all. Below this the camera is held here and the state is cropped, which is what zooming in is.
 */
export const ZOOM_UF_MIN = 4.9;
/** Dots and cluster numbers switch colour here (the middle of the band, where the state is half faded). */
const VIRA = 5.8;

/**
 * A zoom the camera may REST at for a tapped state: at least ZOOM_UF_MIN, and never inside the band where the state is half faded to paper (DE – ATE).
 * A state that would land in it is moved to the nearer side: a little farther (its whole outline stays in view) or a little closer.
 */
export function zoomDeRepouso(zoom: number): number {
  const z = Math.max(zoom, ZOOM_UF_MIN);
  return z > DE && z < ATE ? (z < VIRA ? DE - 0.05 : ATE) : z;
}

export const CIDADE_SEM_SELECAO: ExpressionSpecification = ["all", naoAgrupada, ["==", ["get", "s"], ""]];
/** The outline of the picked state: one layer per region (its colour fades with the zoom), so each takes its own state or none (`uf` ""). */
export const idSelecaoUf = (r: RegionSlug) => `uf-selecao-${r}`;
export const filtroSelecaoUf = (r: RegionSlug, uf: string): ExpressionSpecification => ["all", ehRegiao(r), ["==", ["get", "uf"], uf]];

/**
 * The labels of the states with designs, in three layers by zoom (exact: a layer's own min/maxzoom, not a zoom inside the expression):
 * far out only the initials, then initials + count, and the tiny states (`pequena`) only once there is room. Collisions are ON: the larger state keeps its
 * label (`ordem` is the rank by area) and the smaller one's is dropped, instead of the two printing over each other.
 */
function rotulosDosEstados(p: Paleta): LayerSpecification[] {
  // Smaller and without the default padding around the text: PR, SC and RS are ~24 px apart on a phone, and the label of SC (the smallest of the three) must fit.
  const sigla: ExpressionSpecification = ["format", ["get", "uf"], { "font-scale": 1.2 }];
  const comContagem: ExpressionSpecification = ["format", ["get", "uf"], { "font-scale": 1.5 }, "\n", {}, ["get", "sub"], { "font-scale": 0.8 }];
  const grande: ExpressionSpecification = ["!", ["get", "pequena"]];
  const um = (id: string, filter: ExpressionSpecification, texto: ExpressionSpecification, zoom: { minzoom?: number; maxzoom?: number }, padding = 2): LayerSpecification => ({
    id,
    type: "symbol",
    source: "ufs-rotulos",
    filter,
    ...zoom,
    layout: { "text-field": texto, "text-font": FONTE, "text-size": 14, "text-line-height": 1.2, "text-padding": padding, "symbol-sort-key": ["get", "ordem"] },
    // The halo keeps the label legible over the municipal borders behind it. Per property only (no zoom), so one layer serves every region.
    paint: { "text-color": BRANCO, "text-halo-color": daRegiao(p, "primaria"), "text-halo-width": 1.2, "text-opacity": porZoom(4.72, 1, 4.82, 0) },
  });
  return [
    um("uf-rotulo-sigla", ["all", temCidades, grande], sigla, { maxzoom: ROTULO_CONTAGEM_DE }, 0),
    um("uf-rotulo-com", ["all", temCidades, grande], comContagem, { minzoom: ROTULO_CONTAGEM_DE }),
    um("uf-rotulo-pequeno", ["all", temCidades, ["!", grande]], comContagem, { minzoom: ROTULO_PEQUENO_DE }),
  ];
}

export function camadas(p: Paleta): LayerSpecification[] {
  // One set per region, because the colours that FADE (the state to paper, the borders, the dots) cannot be picked by a property and interpolated by
  // the zoom in the same expression (see `daRegiao`). Each set reads only its region's features, through the filter.
  const porRegiao = REGION_SLUGS.map((r) => {
    const c = p.regioes[r];
    const daqui = ehRegiao(r);
    // On the state's colour the accent reads; once the state is paper, the main colour does.
    const sobreTerra = porZoom(DE, c.destaque, ATE, c.primaria);
    const ponto = porZoom(VIRA - 0.1, c.destaque, VIRA + 0.1, c.primaria);
    return {
      preenchimento: { id: `uf-com-${r}`, type: "fill", source: "ufs", filter: ["all", temCidades, daqui], paint: { "fill-color": porZoom(DE, c.primaria, ATE, p.terra) } },
      divisas: {
        // Below the state outlines and above the fill. Starts empty; the data is set once the map has drawn its first frame.
        id: `divisas-${r}`,
        type: "line",
        source: "divisas",
        minzoom: DIVISAS_DE,
        filter: daqui,
        layout: { "line-join": "round" },
        paint: {
          // Gold on the state's colour, then the DARK main colour as the state passes through its half-faded grey (where a softened line would be
          // the same tone as the ground and vanish), then the soft hairline on paper.
          "line-color": porZoom(DE, c.destaque, VIRA - 0.1, c.destaque, VIRA + 0.1, c.primaria, ATE, c.divisa),
          "line-width": porZoom(4.5, 0.5, 8, 0.9, 11, 1.3),
          "line-opacity": porZoom(DIVISAS_DE, 0, 4.7, 0.45, DE, 0.55, ATE, 1),
        },
      },
      linha: { id: `uf-linha-com-${r}`, type: "line", source: "ufs", filter: ["all", temCidades, daqui], paint: { "line-color": sobreTerra, "line-width": porZoom(2, 0.6, 8, 1.6) } },
      selecao: { id: idSelecaoUf(r), type: "line", source: "ufs", filter: filtroSelecaoUf(r, ""), paint: { "line-color": sobreTerra, "line-width": 3.5 } },
      // A cluster takes the colour of the region most of its cities belong to.
      agrupamento: {
        id: `agrupamento-${r}`,
        minzoom: CIDADES_DE,
        type: "circle",
        source: "cidades",
        filter: ["all", ["has", "point_count"], ehRegiao(r, regiaoDoAgrupamento)],
        paint: {
          "circle-color": ponto,
          "circle-stroke-color": BRANCO,
          "circle-stroke-width": 2,
          "circle-radius": ["step", ["get", "point_count"], 14, 10, 18, 40, 23, 150, 29],
          "circle-opacity": porZoom(CIDADES_DE, 0, 4.86, 1),
          "circle-stroke-opacity": porZoom(CIDADES_DE, 0, 4.86, 1),
        },
      },
      cidade: {
        id: `cidade-${r}`,
        minzoom: CIDADES_DE,
        type: "circle",
        source: "cidades",
        filter: ["all", naoAgrupada, daqui],
        paint: { "circle-color": ponto, "circle-stroke-color": BRANCO, "circle-stroke-width": 1.75, "circle-radius": porZoom(5, 4, 10, 8) },
      },
    } satisfies Record<string, LayerSpecification>;
  });
  const cada = <K extends keyof (typeof porRegiao)[number]>(chave: K): LayerSpecification[] => porRegiao.map((c) => c[chave]);
  return [
    { id: "uf-sem", type: "fill", source: "ufs", filter: semCidades, paint: { "fill-color": p.foraTerra } },
    ...cada("preenchimento"),
    ...cada("divisas"),
    { id: "uf-linha-sem", type: "line", source: "ufs", filter: semCidades, paint: { "line-color": p.foraLinha, "line-width": porZoom(2, 0.5, 8, 1.2) } },
    ...cada("linha"),
    ...cada("selecao"),
    {
      // Below the labels of the states with designs: where two labels collide the placement goes to the layer on top (the one drawn last), and these
      // plain ones must never take the place of a count.
      id: "uf-rotulo-sem",
      type: "symbol",
      source: "ufs-rotulos",
      filter: semCidades,
      layout: { "text-field": ["get", "uf"], "text-font": FONTE, "text-size": 12, "symbol-sort-key": ["get", "ordem"] },
      paint: { "text-color": p.foraTexto, "text-opacity": porZoom(5.5, 1, 6.5, 0) },
    },
    ...rotulosDosEstados(p),
    ...cada("agrupamento"),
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
    ...cada("cidade"),
    {
      id: "cidade-selecao",
      minzoom: CIDADES_DE,
      type: "circle",
      source: "cidades",
      filter: CIDADE_SEM_SELECAO,
      paint: { "circle-color": daRegiao(p, "destaque"), "circle-stroke-color": daRegiao(p, "primaria"), "circle-stroke-width": 3, "circle-radius": porZoom(5, 5.5, 10, 10) },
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
export const CAMADAS_TOCAVEIS = [...REGION_SLUGS.map((r) => `cidade-${r}`), ...REGION_SLUGS.map((r) => `agrupamento-${r}`), ...REGION_SLUGS.map((r) => `uf-com-${r}`), "uf-sem"];

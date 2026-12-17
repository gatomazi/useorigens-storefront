import type { RegionSlug } from "@/lib/geo/regions";
import type { MapaPonto } from "@/lib/mapa/pontos";

/** What the visitor picked on the map: a state (any of the 27) or a city that has designs. */
export type Selecao = { tipo: "uf"; uf: string } | { tipo: "cidade"; u: string; s: string };

export type StatsUf = { c: number; m: number };

export type DadosMapa = {
  /** The regions that answered, Sul first: what is on the map. */
  regioes: RegionSlug[];
  cidades: MapaPonto[];
  /** GeoJSON of the 27 states with `c` (cities with designs) and `m` (designs summed) added, and the label text. */
  ufs: GeoJSON.FeatureCollection;
  statsUf: ReadonlyMap<string, StatsUf>;
  nomesUf: Readonly<Record<string, string>>;
};

import type { RegionSlug } from "@/lib/geo/regions";
import type { MapaPonto, MapaSemPonto } from "@/lib/mapa/pontos";

/**
 * What the visitor picked on the map: a state (any of the 27) or a city that has designs. A city without a dot (`semPonto`: a Federal District
 * administrative region, found by the search) has no dot to light up, so its state is outlined instead.
 */
export type Selecao = { tipo: "uf"; uf: string } | { tipo: "cidade"; u: string; s: string; semPonto?: true };

export type StatsUf = { c: number; m: number };

export type DadosMapa = {
  /** The regions that answered, Sul first: what is on the map. */
  regioes: RegionSlug[];
  cidades: MapaPonto[];
  /** Places with designs and no centroid: only the search lists them. */
  semPonto: MapaSemPonto[];
  /** GeoJSON of the 27 states with `c` (cities with designs) and `m` (designs summed) added, and the label text. */
  ufs: GeoJSON.FeatureCollection;
  statsUf: ReadonlyMap<string, StatsUf>;
  nomesUf: Readonly<Record<string, string>>;
};

export type RegionSlug = "sul" | "norte" | "centro-oeste";

export type Region = {
  slug: RegionSlug;
  name: string;
  /** The name people search for and the old stores carried ("Use Sul"); not always "Use" + name: the Centro-Oeste brand is "Use Centro". */
  brand: string;
  /** Regional INK store that currently sells this region's products. */
  storeKey: CommerceStoreKey;
  ufs: readonly string[];
};

export type CommerceStoreKey = "use-sul" | "use-norte" | "use-centro" | "use-origens";

export const REGIONS: Readonly<Record<RegionSlug, Region>> = {
  sul: { slug: "sul", name: "Sul", brand: "Use Sul", storeKey: "use-sul", ufs: ["PR", "SC", "RS"] },
  norte: {
    slug: "norte",
    name: "Norte",
    brand: "Use Norte",
    storeKey: "use-norte",
    ufs: ["AC", "AM", "AP", "PA", "RO", "RR", "TO"],
  },
  "centro-oeste": {
    slug: "centro-oeste",
    name: "Centro-Oeste",
    brand: "Use Centro",
    storeKey: "use-centro",
    ufs: ["DF", "GO", "MS", "MT"],
  },
};

export const REGION_SLUGS = Object.keys(REGIONS) as RegionSlug[];

export const UF_TO_REGION: Readonly<Record<string, RegionSlug>> = Object.fromEntries(
  Object.values(REGIONS).flatMap((r) => r.ufs.map((uf) => [uf, r.slug] as const)),
);

export const STATE_NAMES: Readonly<Record<string, string>> = {
  AC: "Acre",
  AM: "Amazonas",
  AP: "Amapá",
  DF: "Distrito Federal",
  GO: "Goiás",
  MS: "Mato Grosso do Sul",
  MT: "Mato Grosso",
  PA: "Pará",
  PR: "Paraná",
  RO: "Rondônia",
  RR: "Roraima",
  RS: "Rio Grande do Sul",
  SC: "Santa Catarina",
  TO: "Tocantins",
};

export function isRegionSlug(value: string): value is RegionSlug {
  return value in REGIONS;
}

/** State capitals (official). Used to put the capital's IBGE region first among the shortcuts. */
export const STATE_CAPITAL_SLUG: Readonly<Record<string, string>> = {
  RS: "porto-alegre",
  SC: "florianopolis",
  PR: "curitiba",
  AC: "rio-branco",
  AM: "manaus",
  AP: "macapa",
  PA: "belem",
  RO: "porto-velho",
  RR: "boa-vista",
  TO: "palmas",
  DF: "brasilia",
  GO: "goiania",
  MS: "campo-grande",
  MT: "cuiaba",
};

/** The INK store that becomes the single store (docs/migracao-ink/origens-ink-reconciliacao.md). */
export const SINGLE_STORE_KEY: CommerceStoreKey = "use-sul";

/**
 * The INK stores a region's document may point at: its own store and the single store (which sells the three regions in single-store mode).
 * Which one the storefront actually serves depends on the commerce mode (commerce-mode.ts `storeForRegion`); a ref to the other is dropped.
 */
export const regionMayUseStore = (region: RegionSlug, store: unknown): boolean => store === REGIONS[region].storeKey || store === SINGLE_STORE_KEY;

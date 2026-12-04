/** The municipalities of the states the "Seu bairro" map can draw (`scripts/build-malha-sul.mts`): { UF: { w, h, cities: { name: [ring, …] } } }. */
export type MapData = Record<string, { w: number; h: number; cities: Record<string, number[][]> }>;

let loaded: Promise<MapData> | null = null;
/** Loaded on demand and once: ~200 KB that only a page with a map layer needs. */
export const loadMaps = (): Promise<MapData> => (loaded ??= import("./sul.json").then((m) => m.default as MapData));

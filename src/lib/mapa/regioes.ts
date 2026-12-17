import { REGIONS, UF_TO_REGION, type RegionSlug } from "../geo/regions";

/**
 * The map shows every launched region at once (src/lib/regions/launched.ts decides which), so "the region" of a tap is never a prop: it is the
 * region of the state that was tapped. PURE (no I/O), so the browser and the tests share it.
 */

/** The region a state belongs to; undefined for the states the store does not cover (Nordeste, Sudeste). */
export const regiaoDaUf = (uf: string): RegionSlug | undefined => UF_TO_REGION[uf];

/** The states of these regions, in the order of the regions given. */
export const ufsDasRegioes = (regioes: readonly RegionSlug[]): string[] => regioes.flatMap((r) => REGIONS[r].ufs);

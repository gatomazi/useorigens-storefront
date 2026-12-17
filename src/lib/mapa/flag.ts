import "server-only";

/**
 * Visibility of the interactive map (/mapa and /api/mapa/*), read at render time from the runtime env, like MEU_PEQUENO_MUNDO
 * (src/lib/mundo/flag.ts): production stays exactly as before until someone deliberately turns it on.
 *
 *   MAPA_CIDADES unset / anything else → off: no page and no data routes (404), no link anywhere in the store.
 *   MAPA_CIDADES=on                    → the page answers (noindex, nothing links to it) and so do its data routes.
 */
export const mapaAtivo = (): boolean => process.env.MAPA_CIDADES === "on";

export const MAPA_CAMINHO = "/mapa";

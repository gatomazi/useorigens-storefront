import type { MapaPonto } from "./pontos";

/**
 * City search of the map (pure; the component only draws it). The ~1,200 cities are already in the page, so it filters here, with no request.
 * Matches the start of the name first ("gra" → Gramado before Arroio Grande), then the start of a later word ("rs" → the cities of RS, "do sul"),
 * then anywhere in the name. The curated showcase (`d`, src/lib/site.ts) wins ties, then the name, then the state (so the order never depends on which list a place came from). "gramado rs" works too, which tells apart
 * the cities that share a name across states.
 */
export const MAX_RESULTADOS = 8;

/** Lower case without accents, so "sao leopoldo" finds "São Leopoldo". */
export const normalizar = (texto: string) => texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

/** What the search needs of a place: a city with a dot, or one without (`MapaSemPonto`: found here only). */
export type Buscavel = Pick<MapaPonto, "n" | "u" | "s"> & { d?: number };

export type IndiceBusca<T extends Buscavel = MapaPonto> = readonly {
  p: T;
  nome: string;
  chave: string;
}[];

export function indexar<T extends Buscavel>(cidades: readonly T[]): IndiceBusca<T> {
  return cidades.map((p) => ({
    p,
    nome: normalizar(p.n),
    chave: normalizar(`${p.n} ${p.u}`),
  }));
}

export function buscar<T extends Buscavel>(indice: IndiceBusca<T>, texto: string, max = MAX_RESULTADOS): T[] {
  const q = normalizar(texto);
  if (q === "") return [];
  const achados: { p: T; rank: number }[] = [];
  for (const e of indice) {
    const rank = e.chave.startsWith(q) ? 0 : e.chave.includes(` ${q}`) ? 1 : e.nome.includes(q) ? 2 : -1;
    if (rank >= 0) achados.push({ p: e.p, rank });
  }
  achados.sort((a, b) => a.rank - b.rank || (a.p.d ?? 999) - (b.p.d ?? 999) || a.p.n.localeCompare(b.p.n, "pt-BR") || a.p.u.localeCompare(b.p.u));
  return achados.slice(0, max).map((a) => a.p);
}

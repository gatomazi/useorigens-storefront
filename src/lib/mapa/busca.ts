import type { MapaPonto } from "./pontos";

/**
 * City search of the map (pure; the component only draws it). The ~1,200 cities are already in the page, so it filters here, with no request.
 * Matches the start of the name first ("gra" → Gramado before Arroio Grande), then the start of a later word ("rs" → the cities of RS, "do sul"),
 * then anywhere in the name. The curated showcase (`d`, src/lib/site.ts) wins ties, then the name. "gramado rs" works too, which tells apart
 * the cities that share a name across states.
 */
export const MAX_RESULTADOS = 8;

/** Lower case without accents, so "sao leopoldo" finds "São Leopoldo". */
export const normalizar = (texto: string) => texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();

export type IndiceBusca = readonly {
  p: MapaPonto;
  nome: string;
  chave: string;
}[];

export function indexar(cidades: readonly MapaPonto[]): IndiceBusca {
  return cidades.map((p) => ({
    p,
    nome: normalizar(p.n),
    chave: normalizar(`${p.n} ${p.u}`),
  }));
}

export function buscar(indice: IndiceBusca, texto: string, max = MAX_RESULTADOS): MapaPonto[] {
  const q = normalizar(texto);
  if (q === "") return [];
  const achados: { p: MapaPonto; rank: number }[] = [];
  for (const e of indice) {
    const rank = e.chave.startsWith(q) ? 0 : e.chave.includes(` ${q}`) ? 1 : e.nome.includes(q) ? 2 : -1;
    if (rank >= 0) achados.push({ p: e.p, rank });
  }
  achados.sort((a, b) => a.rank - b.rank || (a.p.d ?? 999) - (b.p.d ?? 999) || a.p.n.localeCompare(b.p.n, "pt-BR"));
  return achados.slice(0, max).map((a) => a.p);
}

"use client";

import Image from "next/image";
import type { CityJourneyData } from "@/lib/catalog/city-journey";
import { formatPrice, numberPt, pluralCidades } from "@/lib/format";
import type { RegionSlug } from "@/lib/geo/regions";
import type { MapaPonto } from "@/lib/mapa/pontos";
import styles from "./mapa.module.css";
import type { DadosMapa, Selecao } from "./tipos";

export type EstadoJornada =
  | { status: "idle" }
  | { status: "carregando" }
  | { status: "erro"; motivo: string }
  | { status: "ok"; data: CityJourneyData };

type Props = {
  region: RegionSlug;
  dados: DadosMapa | null;
  sel: Selecao | null;
  jornada: EstadoJornada;
  onCidade: (ponto: MapaPonto) => void;
  onFechar: () => void;
  onRegiao: () => void;
  onRepetir: () => void;
};

const MODELOS = (n: number) => `${numberPt.format(n)} ${n === 1 ? "modelo" : "modelos"}`;

/**
 * The panel beside (desktop) or under (phone) the map. It always says what you are looking at and what the next move is, in three states:
 * nothing picked (how the map works), a state, a city. A state without designs says so and points to "Quero minha cidade" instead of
 * going quiet; every path ends in the store (the city page or an INK product), the same destinations as the "Sua cidade" journey.
 */
export function Painel({ region, dados, sel, jornada, onCidade, onFechar, onRegiao, onRepetir }: Props) {
  const lojaHref = `/${region}`;
  return (
    <aside className={styles.painel} data-estado={sel?.tipo ?? "vazio"} aria-label="Detalhes do que está no mapa" aria-live="polite">
      <div className={styles.painelTopo}>
        <a href={lojaHref} className={styles.voltarLoja}>
          <span aria-hidden="true">←</span> Use Origens
        </a>
        {sel && (
          <button type="button" className={styles.botaoTexto} onClick={onFechar}>
            Fechar
          </button>
        )}
      </div>
      {!dados ? null : sel === null ? (
        <Inicio region={region} dados={dados} onRegiao={onRegiao} />
      ) : sel.tipo === "uf" ? (
        <Estado region={region} dados={dados} uf={sel.uf} onCidade={onCidade} onRegiao={onRegiao} />
      ) : (
        <Cidade jornada={jornada} onRegiao={onRegiao} onRepetir={onRepetir} />
      )}
    </aside>
  );
}

function Inicio({ region, dados, onRegiao }: { region: RegionSlug; dados: DadosMapa; onRegiao: () => void }) {
  const modelos = dados.cidades.reduce((soma, c) => soma + c.m, 0);
  return (
    <div className={styles.corpo}>
      <h1 className={styles.titulo}>Mapa das origens</h1>
      <p className={styles.texto}>
        Aproxime para ver as cidades e toque numa para ver as camisetas dela. Afaste para ver os estados.
      </p>
      <p className={styles.numeros}>
        {pluralCidades(dados.cidades.length)} · {MODELOS(modelos)}
      </p>
      <div className={styles.acoes}>
        <button type="button" className={styles.botaoTexto} onClick={onRegiao}>
          Ver a região toda
        </button>
        <a className={styles.botaoTexto} href={`/${region}?abrir=cidade`}>
          Prefere buscar pelo nome?
        </a>
      </div>
    </div>
  );
}

function Estado({ region, dados, uf, onCidade, onRegiao }: { region: RegionSlug; dados: DadosMapa; uf: string; onCidade: (p: MapaPonto) => void; onRegiao: () => void }) {
  const nome = dados.nomesUf[uf] ?? uf;
  const stats = dados.statsUf.get(uf);
  if (!stats) {
    return (
      <div className={styles.corpo}>
        <h2 className={styles.titulo}>{nome}</h2>
        <p className={styles.texto}>Ainda não temos camisetas de {nome}. Quer ver a sua cidade por aqui? Conte para a gente.</p>
        <div className={styles.acoes}>
          <a className={styles.botao} href={`/${region}/minha-cidade`}>
            Quero minha cidade
          </a>
          <button type="button" className={styles.botaoTexto} onClick={onRegiao}>
            Voltar às camisetas
          </button>
        </div>
      </div>
    );
  }
  const destaques = dados.cidades.filter((c) => c.u === uf && c.d !== undefined).sort((a, b) => (a.d ?? 0) - (b.d ?? 0)).slice(0, 8);
  return (
    <div className={styles.corpo}>
      <h2 className={styles.titulo}>{nome}</h2>
      <p className={styles.numeros}>
        {pluralCidades(stats.c)} · {MODELOS(stats.m)}
      </p>
      {destaques.length > 0 && (
        <>
          <p className={styles.rotulo}>Em destaque</p>
          <ul className={styles.chips}>
            {destaques.map((c) => (
              <li key={c.s}>
                <button type="button" className={styles.chip} onClick={() => onCidade(c)}>
                  {c.n}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      <div className={styles.acoes}>
        <a className={styles.botao} href={`/${region}/${uf.toLowerCase()}`}>
          Ver as camisetas de {nome}
        </a>
        <button type="button" className={styles.botaoTexto} onClick={onRegiao}>
          Ver a região toda
        </button>
      </div>
    </div>
  );
}

function Cidade({ jornada, onRegiao, onRepetir }: { jornada: EstadoJornada; onRegiao: () => void; onRepetir: () => void }) {
  if (jornada.status === "idle" || jornada.status === "carregando") {
    return (
      <div className={styles.corpo} aria-busy="true">
        <div className={`${styles.esqueleto} ${styles.esqueletoTitulo}`} />
        <div className={styles.grade}>
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className={`${styles.esqueleto} ${styles.esqueletoCard}`} />
          ))}
        </div>
      </div>
    );
  }
  if (jornada.status === "erro") {
    return (
      <div className={styles.corpo}>
        <p className={styles.texto}>Não deu para carregar as camisetas desta cidade agora.</p>
        <div className={styles.acoes}>
          <button type="button" className={styles.botao} onClick={onRepetir}>
            Tentar de novo
          </button>
          <button type="button" className={styles.botaoTexto} onClick={onRegiao}>
            Ver a região toda
          </button>
        </div>
      </div>
    );
  }
  const { place, models } = jornada.data;
  return (
    <>
      <div className={styles.corpo}>
        <h2 className={styles.titulo}>
          {place.name} <span className={styles.uf}>{place.uf}</span>
        </h2>
        <p className={styles.numeros}>{models.length === 0 ? "Sem camisetas à venda agora" : `${MODELOS(models.length)} · ${place.subtitle}`}</p>
        <ul className={styles.grade}>
          {models.map((m, i) => {
            const peca = m.pieces[0];
            return (
              <li key={m.familyId}>
                <a className={styles.card} href={peca.href}>
                  <span className={styles.foto}>
                    <Image src={peca.image} alt="" fill sizes="(min-width: 900px) 170px, 44vw" quality={70} loading={i < 4 ? "eager" : undefined} />
                  </span>
                  <span className={styles.cardNome}>{m.name}</span>
                  <span className={styles.cardPreco}>
                    {peca.listPrice !== undefined && <s className={styles.preco0}>{formatPrice(peca.listPrice)}</s>} {formatPrice(peca.price)}
                  </span>
                </a>
              </li>
            );
          })}
        </ul>
      </div>
      <div className={styles.rodape}>
        <a className={styles.botao} href={place.page}>
          Ver tudo de {place.name}
        </a>
        <button type="button" className={styles.botaoTexto} onClick={onRegiao}>
          Ver a região toda
        </button>
      </div>
    </>
  );
}

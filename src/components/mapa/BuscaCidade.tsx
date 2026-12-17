"use client";

import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { minhaCidadeHref } from "@/lib/catalog/city-finder-shared";
import type { RegionSlug } from "@/lib/geo/regions";
import { buscar, indexar } from "@/lib/mapa/busca";
import type { MapaPonto, MapaSemPonto } from "@/lib/mapa/pontos";
import styles from "./mapa.module.css";

/**
 * Search by city name, across every region on the map (the matching is src/lib/mapa/busca.ts; `regiaoPadrao` is only where "Quero minha cidade" opens). Picking one is the same as tapping its dot: the panel opens on it and the map
 * zooms to it (`onEscolher`). A combobox: arrows move, Enter picks, Escape closes. It also lists the places that have designs but no dot on the map
 * (`semPonto`: the Federal District's administrative regions); picking one frames its state.
 */
export function BuscaCidade({ regiaoPadrao, cidades, semPonto, onEscolher }: { regiaoPadrao: RegionSlug; cidades: readonly MapaPonto[]; semPonto: readonly MapaSemPonto[]; onEscolher: (p: MapaPonto | MapaSemPonto) => void }) {
  const id = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [texto, setTexto] = useState("");
  const [aberto, setAberto] = useState(false);
  const [ativo, setAtivo] = useState(0);
  const [focado, setFocado] = useState(false);

  const indice = useMemo(() => indexar<MapaPonto | MapaSemPonto>([...cidades, ...semPonto]), [cidades, semPonto]);
  const resultados = useMemo(() => buscar(indice, texto), [indice, texto]);
  const q = texto.trim();

  const lista = aberto && q !== "";
  const idOpcao = (i: number) => `${id}-opcao-${i}`;

  const escolher = (p: MapaPonto | MapaSemPonto) => {
    setTexto("");
    setAberto(false);
    setAtivo(0);
    // On a phone this also puts the keyboard away, so the map and the panel of the city are what is left on screen.
    inputRef.current?.blur();
    onEscolher(p);
  };

  // The way out of search mode: on a phone the sheet covers the whole screen while the field has focus, and closing the keyboard does not always
  // blur it (Android), so there has to be a button that gives the map back.
  const cancelar = () => {
    setTexto("");
    setAberto(false);
    setAtivo(0);
    inputRef.current?.blur();
  };

  const aoTeclar = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      if (resultados.length === 0) return;
      e.preventDefault();
      setAberto(true);
      const passo = e.key === "ArrowDown" ? 1 : -1;
      setAtivo((i) => (i + passo + resultados.length) % resultados.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (lista && resultados[ativo]) escolher(resultados[ativo]);
    } else if (e.key === "Escape") {
      if (lista) {
        e.preventDefault();
        setAberto(false);
      } else setTexto("");
    }
  };

  return (
    // Not announced as it changes: the panel around it is a live region, and a list that is rewritten at every key would be read out at every key.
    <div className={styles.busca} role="search" aria-live="off">
      <label htmlFor={`${id}-campo`} className={styles.somenteLeitor}>
        Buscar cidade
      </label>
      <div className={styles.buscaLinha}>
        <input
          id={`${id}-campo`}
          ref={inputRef}
          className={styles.campo}
          type="text"
          role="combobox"
          aria-expanded={lista && resultados.length > 0}
          aria-controls={`${id}-lista`}
          aria-autocomplete="list"
          aria-activedescendant={lista && resultados.length > 0 ? idOpcao(ativo) : undefined}
          placeholder="Buscar cidade"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          enterKeyHint="go"
          value={texto}
          onChange={(e) => {
            setTexto(e.target.value);
            setAberto(true);
            setAtivo(0);
          }}
          onFocus={() => {
            setAberto(true);
            setFocado(true);
          }}
          onBlur={() => {
            setAberto(false);
            setFocado(false);
          }}
          onKeyDown={aoTeclar}
        />
        {(focado || texto !== "") && (
          // mousedown would blur the field first, and the button would be gone before the click lands.
          <button type="button" className={styles.botaoTexto} onMouseDown={(e) => e.preventDefault()} onClick={cancelar}>
            Cancelar
          </button>
        )}
      </div>
      {lista &&
        (resultados.length > 0 ? (
          <ul id={`${id}-lista`} role="listbox" aria-label="Cidades encontradas" className={styles.opcoes}>
            {resultados.map((p, i) => (
              <li
                key={`${p.u}/${p.s}`}
                id={idOpcao(i)}
                role="option"
                aria-selected={i === ativo}
                className={styles.opcao}
                // mousedown would blur the field (and close the list) before the click lands.
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setAtivo(i)}
                onClick={() => escolher(p)}
              >
                {p.n} <span className={styles.opcaoUf}>{p.u}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className={styles.semResultado} role="status">
            Nenhuma cidade com esse nome por aqui.{" "}
            <a className={styles.botaoTexto} href={minhaCidadeHref(regiaoPadrao)} onMouseDown={(e) => e.preventDefault()}>
              Quero minha cidade
            </a>
          </p>
        ))}
    </div>
  );
}

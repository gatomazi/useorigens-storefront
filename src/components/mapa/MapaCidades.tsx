"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import { AttributionControl, Map as MapLibreMap, NavigationControl, setWorkerUrl, type GeoJSONSource, type LngLatBoundsLike, type MapMouseEvent } from "maplibre-gl";
import { useCallback, useEffect, useRef, useState } from "react";
import type { CityJourneyData } from "@/lib/catalog/city-journey";
import { pluralCidades } from "@/lib/format";
import type { RegionSlug } from "@/lib/geo/regions";
import type { MapaPonto, MapaPontos } from "@/lib/mapa/pontos";
import { regionThemeStyle } from "@/lib/theme/region-theme";
import { CAMADAS_TOCAVEIS, CIDADE_SEM_SELECAO, camadas, estiloBase, paletaDaRegiao } from "./estilo";
import { Painel, type EstadoJornada } from "./Painel";
import styles from "./mapa.module.css";
import type { DadosMapa, Selecao, StatsUf } from "./tipos";

/**
 * How far you can pan: South America and a lot of margin, never the other continents. Deliberately loose: MapLibre also refuses to zoom out
 * past the point where this box fills the screen, so a box hugging Brazil kept a wide window from ever showing all the states at once.
 */
const LIMITES: LngLatBoundsLike = [[-125, -65], [45, 45]];
const ZOOM_CIDADE = 8.4;
const LARGURA_DESKTOP = 900;

type Estatico = { type: "FeatureCollection"; features: GeoJSON.Feature[] };

/** The state outlines with what the style reads from each: how many cities/designs the store has there and the label's second line. */
function prepararDados(region: RegionSlug, pontos: MapaPonto[], estados: GeoJSON.FeatureCollection): DadosMapa {
  const statsUf = new Map<string, StatsUf>();
  for (const p of pontos) {
    const atual = statsUf.get(p.u) ?? { c: 0, m: 0 };
    statsUf.set(p.u, { c: atual.c + 1, m: atual.m + p.m });
  }
  const nomesUf: Record<string, string> = {};
  const areaDaCaixa = (b: number[]) => (b[2] - b[0]) * (b[3] - b[1]);
  const ordenados = [...estados.features].sort((a, b) => areaDaCaixa(b.properties?.bbox) - areaDaCaixa(a.properties?.bbox));
  const features = estados.features.map((f) => {
    const { uf, nome } = f.properties as { uf: string; nome: string };
    nomesUf[uf] = nome;
    const c = statsUf.get(uf)?.c ?? 0;
    return { ...f, properties: { ...f.properties, c, m: statsUf.get(uf)?.m ?? 0, sub: c > 0 ? pluralCidades(c) : "", ordem: ordenados.indexOf(f) } };
  });
  return { region, cidades: pontos, ufs: { type: "FeatureCollection", features }, statsUf, nomesUf };
}

function caixaDasUfs(ufs: GeoJSON.FeatureCollection, lista: readonly string[]): [number, number, number, number] {
  const boxes = ufs.features.filter((f) => lista.includes(f.properties?.uf)).map((f) => f.properties?.bbox as number[]);
  return [Math.min(...boxes.map((b) => b[0])), Math.min(...boxes.map((b) => b[1])), Math.max(...boxes.map((b) => b[2])), Math.max(...boxes.map((b) => b[3]))];
}

/**
 * The interactive map: states from afar, cities up close, and the designs of whatever you tap (src/components/mapa/Painel.tsx). Prototype of
 * 16/12/2026, behind MAPA_CIDADES. Everything MapLibre-specific about how it looks is in estilo.ts; the data comes from /api/mapa.
 */
export default function MapaCidades({ region, ufsDaRegiao }: { region: RegionSlug; ufsDaRegiao: readonly string[] }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const dadosRef = useRef<DadosMapa | null>(null);
  const selRef = useRef<Selecao | null>(null);
  const [dados, setDados] = useState<DadosMapa | null>(null);
  const [erro, setErro] = useState(false);
  const [tentativaDados, setTentativaDados] = useState(0);
  const [tentativaJornada, setTentativaJornada] = useState(0);
  const [sel, setSel] = useState<Selecao | null>(null);
  const [jornada, setJornada] = useState<{ chave: string; estado: EstadoJornada }>({ chave: "", estado: { status: "idle" } });

  const margem = useCallback((comSelecao: boolean) => {
    const el = containerRef.current;
    const desktop = (el?.clientWidth ?? 0) >= LARGURA_DESKTOP;
    const altura = el?.clientHeight ?? 700;
    // Nothing picked: the sheet is as tall as its content (search field and opening text), so it is measured, not guessed: a fixed number went
    // stale the day the search field joined it. The cap keeps a sheet that is full screen (field focused) from taking the whole map.
    const folha = el?.parentElement?.querySelector("aside")?.getBoundingClientRect().height;
    // The panel covers the left (desktop) or the lower part (phone): the camera centres on what is left visible.
    return desktop
      ? { top: 56, bottom: 56, right: 96, left: 440 }
      : { top: 24, left: 24, right: 24, bottom: comSelecao || folha === undefined ? Math.round(altura * 0.5) : Math.round(Math.min(folha, altura * 0.6)) + 16 };
  }, []);
  const duracao = () => (window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 700);

  const escolher = useCallback((proxima: Selecao | null) => {
    selRef.current = proxima;
    setSel(proxima);
  }, []);

  // Data: the outlines and the region's cities, in parallel with the library itself.
  useEffect(() => {
    const abort = new AbortController();
    Promise.all([
      fetch("/api/mapa/estados", { signal: abort.signal }).then((r) => (r.ok ? (r.json() as Promise<GeoJSON.FeatureCollection>) : Promise.reject(new Error(String(r.status))))),
      fetch(`/api/mapa/${region}`, { signal: abort.signal }).then((r) => (r.ok ? (r.json() as Promise<MapaPontos>) : Promise.reject(new Error(String(r.status))))),
    ])
      .then(([estados, pontos]) => {
        const montado = prepararDados(region, pontos.cities, estados);
        dadosRef.current = montado;
        setDados(montado);
      })
      .catch((e) => {
        if (!abort.signal.aborted) {
          console.error("mapa: dados indisponíveis", e);
          setErro(true);
        }
      });
    return () => abort.abort();
  }, [region, tentativaDados]);

  // The map itself, once the data is here.
  useEffect(() => {
    const container = containerRef.current;
    if (!dados || !container) return;
    // The bundler cannot emit MapLibre's worker for the browser, so it is served from public/mapa (see public/mapa/LICENSE.txt).
    setWorkerUrl(`${window.location.origin}/mapa/maplibre-gl-worker.mjs`);
    const paleta = paletaDaRegiao(region);
    const abortDivisas = new AbortController();
    const map = new MapLibreMap({
      container,
      style: estiloBase(window.location.origin, paleta),
      bounds: caixaDasUfs(dados.ufs, ufsDaRegiao),
      fitBoundsOptions: { padding: margem(false) },
      maxBounds: LIMITES,
      minZoom: 2.2,
      maxZoom: 12,
      renderWorldCopies: false,
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      attributionControl: false,
    });
    mapRef.current = map;
    // QA hook (Playwright, DevTools): the live map, only outside production builds.
    if (process.env.NODE_ENV !== "production") (window as unknown as { __mapa?: MapLibreMap }).__mapa = map;
    map.touchZoomRotate.disableRotation();
    map.addControl(new NavigationControl({ showCompass: false }), "top-right");
    // Phone: the bottom edge belongs to the sheet, so the credit sits at the top; desktop keeps the usual corner.
    const celular = container.clientWidth < LARGURA_DESKTOP;
    map.addControl(new AttributionControl({ compact: true, customAttribution: "Malhas: IBGE" }), celular ? "top-left" : "bottom-right");

    map.on("load", () => {
      map.addSource("ufs", { type: "geojson", data: dados.ufs as Estatico, promoteId: "uf" });
      map.addSource("ufs-rotulos", {
        type: "geojson",
        data: {
          type: "FeatureCollection",
          features: dados.ufs.features.map((f) => ({
            type: "Feature",
            properties: f.properties,
            geometry: { type: "Point", coordinates: f.properties?.label },
          })),
        },
      });
      map.addSource("cidades", {
        type: "geojson",
        cluster: true,
        clusterRadius: 48,
        // Below zoom 8 cities group; from 8 on every city is its own dot, and ZOOM_CIDADE (8.4) is where a picked city lands: it is never
        // hidden inside a cluster.
        clusterMaxZoom: 7,
        data: {
          type: "FeatureCollection",
          features: dados.cidades.map((p) => ({ type: "Feature", properties: { n: p.n, u: p.u, s: p.s, m: p.m, d: p.d ?? 0 }, geometry: { type: "Point", coordinates: [p.lo, p.la] } })),
        },
      });
      // The borders between municipalities start empty and arrive once the first frame is on screen: they are decoration, so neither the
      // opening nor a failure to load them (the states and cities still work) waits on them.
      map.addSource("divisas", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      for (const layer of camadas(paleta)) map.addLayer(layer);
      map.once("idle", () => {
        fetch(`/api/mapa/${region}/divisas`, { signal: abortDivisas.signal })
          .then((r) => (r.ok ? (r.json() as Promise<GeoJSON.FeatureCollection>) : Promise.reject(new Error(String(r.status)))))
          .then((divisas) => (map.getSource("divisas") as GeoJSONSource | undefined)?.setData(divisas))
          .catch((e) => {
            if (!abortDivisas.signal.aborted) console.warn("mapa: divisas dos municípios indisponíveis", e);
          });
      });
    });

    const aoClicar = async (e: MapMouseEvent) => {
      const f = map.queryRenderedFeatures(e.point, { layers: CAMADAS_TOCAVEIS.filter((id) => map.getLayer(id)) })[0];
      if (!f) {
        escolher(null);
        return;
      }
      const props = f.properties as Record<string, unknown>;
      if (f.layer.id === "agrupamento") {
        const alvo = (f.geometry as GeoJSON.Point).coordinates as [number, number];
        const zoom = await (map.getSource("cidades") as GeoJSONSource).getClusterExpansionZoom(Number(props.cluster_id));
        map.easeTo({ center: alvo, zoom: zoom + 0.25, duration: duracao(), padding: margem(selRef.current !== null) });
      } else if (f.layer.id === "cidade") {
        const alvo = (f.geometry as GeoJSON.Point).coordinates as [number, number];
        escolher({ tipo: "cidade", u: String(props.u), s: String(props.s) });
        map.easeTo({ center: alvo, zoom: Math.max(map.getZoom(), ZOOM_CIDADE), duration: duracao(), padding: margem(true) });
      } else {
        const uf = String(props.uf);
        escolher({ tipo: "uf", uf });
        // Close up, tapping the bare ground of a state only opens its panel: moving the camera would throw away where you were.
        // The box comes from our own table: queried features hand array properties back as JSON text.
        const caixa = dadosRef.current?.ufs.features.find((u) => u.properties?.uf === uf)?.properties?.bbox as [number, number, number, number] | undefined;
        if (caixa && map.getZoom() < 7.5) map.fitBounds(caixa, { padding: margem(true), duration: duracao() });
      }
    };
    map.on("click", aoClicar);
    for (const id of CAMADAS_TOCAVEIS) {
      map.on("mouseenter", id, () => (map.getCanvas().style.cursor = "pointer"));
      map.on("mouseleave", id, () => (map.getCanvas().style.cursor = ""));
    }
    return () => {
      abortDivisas.abort();
      map.remove();
      mapRef.current = null;
    };
    // The map is built once per data set; the camera helpers read refs and the container size, never React state.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dados]);

  // The highlight follows the selection.
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const aplicar = () => {
      if (!map.getLayer("uf-selecao")) return;
      const uf = sel?.tipo === "uf" ? sel.uf : "";
      map.setFilter("uf-selecao", ["==", ["get", "uf"], uf]);
      map.setFilter("cidade-selecao", sel?.tipo === "cidade" ? ["all", ["!", ["has", "point_count"]], ["==", ["get", "u"], sel.u], ["==", ["get", "s"], sel.s]] : CIDADE_SEM_SELECAO);
    };
    if (map.isStyleLoaded() && map.getLayer("uf-selecao")) aplicar();
    else map.once("idle", aplicar);
  }, [sel, dados]);

  // The designs of the selected city: the same endpoint the "Sua cidade" journey reads. The answer is stored with the key it belongs to, so a
  // new pick shows "loading" at once (no stale city for a moment) without setting state when the effect starts.
  const cidadeSel = sel?.tipo === "cidade" ? sel : null;
  const chave = cidadeSel ? `${cidadeSel.u}/${cidadeSel.s}/${tentativaJornada}` : "";
  const estadoJornada: EstadoJornada = !cidadeSel ? { status: "idle" } : jornada.chave === chave ? jornada.estado : { status: "carregando" };
  const ufSel = cidadeSel?.u;
  const slugSel = cidadeSel?.s;
  useEffect(() => {
    if (!ufSel || !slugSel) return;
    const abort = new AbortController();
    fetch(`/api/cidades/${region}/${ufSel.toLowerCase()}/${slugSel}`, { signal: abort.signal })
      .then((r) => (r.ok ? (r.json() as Promise<CityJourneyData>) : Promise.reject(new Error(String(r.status)))))
      .then((data) => setJornada({ chave, estado: { status: "ok", data } }))
      .catch((e) => {
        if (!abort.signal.aborted) setJornada({ chave, estado: { status: "erro", motivo: String(e) } });
      });
    return () => abort.abort();
  }, [ufSel, slugSel, region, chave]);

  const verRegiao = useCallback(() => {
    const map = mapRef.current;
    const d = dadosRef.current;
    escolher(null);
    if (map && d) map.fitBounds(caixaDasUfs(d.ufs, ufsDaRegiao), { padding: margem(false), duration: duracao() });
  }, [escolher, margem, ufsDaRegiao]);

  const irParaCidade = useCallback(
    (p: MapaPonto) => {
      escolher({ tipo: "cidade", u: p.u, s: p.s });
      mapRef.current?.easeTo({ center: [p.lo, p.la], zoom: Math.max(mapRef.current.getZoom(), ZOOM_CIDADE), duration: duracao(), padding: margem(true) });
    },
    [escolher, margem],
  );

  return (
    <div className={styles.raiz} style={regionThemeStyle(region)}>
      <div ref={containerRef} className={styles.mapa} role="application" aria-label="Mapa do Brasil com as cidades que têm camisetas Use Origens" />
      {!dados && (
        <p className={styles.aviso} role="status">
          {erro ? (
            <>
              Não deu para carregar o mapa. <button type="button" className={styles.botaoTexto} onClick={() => {
                  setErro(false);
                  setTentativaDados((n) => n + 1);
                }}>Tentar de novo</button>
            </>
          ) : (
            "Abrindo o mapa…"
          )}
        </p>
      )}
      <Painel
        region={region}
        dados={dados}
        sel={sel}
        jornada={estadoJornada}
        onCidade={irParaCidade}
        onFechar={() => escolher(null)}
        onRegiao={verRegiao}
        onRepetir={() => setTentativaJornada((n) => n + 1)}
      />
    </div>
  );
}

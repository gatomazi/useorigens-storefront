"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { REGIONS, type RegionSlug } from "@/lib/geo/regions";
import { fetchNearPayload, fetchNearPhoto } from "@/lib/search/fetch-results";
import { nearbyPlaces, type NearCity } from "@/lib/search/near-you";
import { SOURCES } from "@/lib/analytics/sources";
import { trackSelectCity } from "@/lib/analytics/track";
import { SuggestionPhoto } from "./SuggestionPhoto";

/**
 * "Perto de você" in the search sheet: the shirt of the city where the visitor is. The location is asked ONLY when the visitor taps the button (a banner of
 * cookies does not stand for it: it is another purpose, and the browser always asks for itself). If the browser already remembers a "yes" it is used
 * without asking again; a remembered "no" hides the button (a dead control). The coordinate is worked out ON THE DEVICE against the region's table of
 * municipalities: it is never sent to the site, never stored. The closest centroid is the right city about 8 times in 10 (98% within the first three), so
 * the closest is offered with the next two as "Não é?".
 */
type State =
  | { kind: "idle" }
  | { kind: "working" }
  | { kind: "ready"; places: NearCity[]; photo: string | null }
  | { kind: "far" } // allowed, but not near any place of this region
  | { kind: "denied" }
  | { kind: "error" };

const INK_PRODUCT_IMAGES = "https://gcp-images.majestic.ink.rsvcloud.com/images/product_v2/";

const cityHref = (region: RegionSlug, c: NearCity) => `/${region}/${c.uf.toLowerCase()}/${c.slug}`;

export function NearYou({ region, onNavigate }: { region: RegionSlug; onNavigate?: () => void }) {
  // The sheet mounts this only after a tap (never on the server): whether the browser can say where the visitor is is known at once.
  const [available, setAvailable] = useState(() => typeof navigator !== "undefined" && Boolean(navigator.geolocation));
  const [state, setState] = useState<State>({ kind: "idle" });
  const alive = useRef(true);
  const controller = useRef<AbortController | null>(null);

  const locate = useCallback(() => {
    setState({ kind: "working" });
    controller.current?.abort();
    const abort = (controller.current = new AbortController());
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        try {
          const payload = await fetchNearPayload(region, abort.signal);
          const places = nearbyPlaces(payload, coords.latitude, coords.longitude);
          if (!alive.current) return;
          if (places.length === 0) return setState({ kind: "far" });
          // The shirt of the closest place, from its own page's data (never from the search: it may leave the cities' designs out). Only the city is asked for,
          // never the coordinate; with no photo the card simply has none (never an empty frame).
          let photo: string | null = null;
          try {
            photo = await fetchNearPhoto(region, places[0].uf, places[0].slug, abort.signal);
          } catch {
            photo = null;
          }
          if (alive.current) setState({ kind: "ready", places, photo });
        } catch {
          if (alive.current && !abort.signal.aborted) setState({ kind: "error" });
        }
      },
      (error) => alive.current && setState(error.code === error.PERMISSION_DENIED ? { kind: "denied" } : { kind: "error" }),
      { enableHighAccuracy: false, maximumAge: 10 * 60 * 1000, timeout: 10_000 },
    );
  }, [region]);

  useEffect(() => {
    alive.current = true;
    if (typeof navigator === "undefined" || !navigator.geolocation) return;
    // A "yes" the browser remembers is used without a new question; a remembered "no" leaves nothing to tap.
    navigator.permissions?.query({ name: "geolocation" }).then(
      (status) => {
        if (!alive.current) return;
        if (status.state === "granted") locate();
        else if (status.state === "denied") setAvailable(false);
      },
      () => undefined,
    );
    return () => {
      alive.current = false;
      controller.current?.abort();
    };
  }, [locate]);

  if (!available) return null;
  const label = "t-label mt-6 mb-2 text-ink-mute";
  const box = "border-2 border-ink bg-white p-3 text-ink";
  const regionName = REGIONS[region].name;

  return (
    <section aria-label="Perto de você" className="mt-2" data-testid="near-you">
      <p className={label} aria-hidden="true">Perto de você</p>
      {state.kind === "idle" && (
        <div className={`${box} flex flex-col gap-3 sm:flex-row sm:items-center`}>
          <div className="min-w-0 flex-1">
            <p className="font-semibold leading-tight">A camiseta da cidade onde você está</p>
            <p className="mt-0.5 text-[0.875rem] leading-snug text-ink-mute">Usa a localização do aparelho. Ela não sai do seu celular.</p>
          </div>
          <button type="button" onClick={locate} className="inline-flex min-h-11 shrink-0 items-center justify-center gap-2 border-2 border-ink px-4 font-semibold transition-colors hover:bg-ink hover:text-white" data-testid="near-you-ask">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11Z" />
              <circle cx="12" cy="10" r="2.4" />
            </svg>
            Usar minha localização
          </button>
        </div>
      )}
      <div role="status" aria-live="polite">
        {state.kind === "working" && <p className={`${box} text-[0.9375rem]`}>Procurando a sua cidade…</p>}
        {state.kind === "far" && <p className={`${box} text-[0.9375rem]`}>Você parece estar longe das cidades do {regionName}. Busque o nome da sua cidade acima.</p>}
        {state.kind === "denied" && <p className={`${box} text-[0.9375rem]`}>Sem a localização não dá para achar a sua cidade. Busque o nome dela acima.</p>}
        {state.kind === "error" && (
          <p className={`${box} text-[0.9375rem]`}>
            Não consegui achar a sua cidade agora.{" "}
            <button type="button" onClick={locate} className="link-static min-h-11 font-semibold">Tentar de novo</button>
          </p>
        )}
      </div>
      {state.kind === "ready" && (
        <div>
          <Link
            href={cityHref(region, state.places[0])}
            onClick={() => {
              trackSelectCity({ city: state.places[0].name, state: state.places[0].uf, region, source: SOURCES.searchNearYou });
              onNavigate?.();
            }}
            className="group flex items-center gap-4 border-2 border-ink bg-white p-3 text-ink transition-colors hover:border-region-primary"
            data-testid="near-you-city"
          >
            <CityShirt src={state.photo} />
            <span className="min-w-0 flex-1">
              <span className="block text-[0.8125rem] font-semibold uppercase tracking-wide text-ink-mute">Você está perto de</span>
              <span className="block text-[1.375rem] font-extrabold leading-tight tracking-tight group-hover:underline sm:text-[1.625rem]">
                {state.places[0].name} · {state.places[0].uf}
              </span>
              <span className="mt-0.5 block text-[0.9375rem] font-semibold">Ver as camisetas da cidade →</span>
            </span>
          </Link>
          {state.places.length > 1 && (
            <div className="mt-2 flex flex-wrap items-center gap-2 text-[0.9375rem]">
              <span className="text-ink-mute">Não é?</span>
              {state.places.slice(1).map((c) => (
                <Link
                  key={c.id}
                  href={cityHref(region, c)}
                  onClick={() => {
                    trackSelectCity({ city: c.name, state: c.uf, region, source: SOURCES.searchNearYou });
                    onNavigate?.();
                  }}
                  className="inline-flex min-h-11 items-center border-2 border-ink px-3 font-semibold transition-colors hover:bg-ink hover:text-white"
                >
                  {c.name} · {c.uf}
                </Link>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

/** The city's shirt beside its name. Nothing at all (no empty frame) when there is no photo, or the one there is cannot be drawn or loaded. */
function CityShirt({ src }: { src: string | null }) {
  const [broken, setBroken] = useState(false);
  if (!src || broken || !src.startsWith(INK_PRODUCT_IMAGES)) return null;
  return (
    <span className="w-20 shrink-0 sm:w-24">
      <SuggestionPhoto src={src} alt="" onBroken={() => setBroken(true)} />
    </span>
  );
}

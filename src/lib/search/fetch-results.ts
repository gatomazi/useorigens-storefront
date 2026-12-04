import type { RegionSlug } from "@/lib/geo/regions";
import type { GlobalSearchResponse } from "./global";
import type { NearPayload } from "./near-you";
import type { SearchSuggestions } from "./suggestions";

/** Every search reads the current published settings, including after reopening the dialog or repeating a query. */
export async function fetchResults(region: RegionSlug, q: string, signal: AbortSignal): Promise<GlobalSearchResponse> {
  const res = await fetch(`/api/busca?${new URLSearchParams({ region, q })}`, { signal, cache: "no-store" });
  if (!res.ok) throw new Error(`search ${res.status}`);
  return res.json() as Promise<GlobalSearchResponse>;
}

/** What the sheet suggests before anything is typed: the same for everybody, so the browser and the CDN may keep it for a few minutes. */
export async function fetchSuggestions(region: RegionSlug, signal: AbortSignal): Promise<SearchSuggestions> {
  const res = await fetch(`/api/busca/sugestoes?${new URLSearchParams({ region })}`, { signal });
  if (!res.ok) throw new Error(`suggestions ${res.status}`);
  return res.json() as Promise<SearchSuggestions>;
}

/** The region's centroid table for "Perto de você": asked only after the visitor allowed the location; nothing about the visitor is sent. */
export async function fetchNearPayload(region: RegionSlug, signal: AbortSignal): Promise<NearPayload> {
  const res = await fetch(`/api/busca/perto?${new URLSearchParams({ region })}`, { signal });
  if (!res.ok) throw new Error(`near ${res.status}`);
  return res.json() as Promise<NearPayload>;
}

/** The photo of a city's shirt (null when it has none): only the city is sent, never the visitor's coordinate. */
export async function fetchNearPhoto(region: RegionSlug, uf: string, slug: string, signal: AbortSignal): Promise<string | null> {
  const res = await fetch(`/api/busca/perto/foto?${new URLSearchParams({ region, uf, slug })}`, { signal });
  if (!res.ok) return null;
  const data = (await res.json()) as { image?: unknown };
  return typeof data.image === "string" ? data.image : null;
}

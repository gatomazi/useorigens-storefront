import type { RegionSlug } from "@/lib/geo/regions";
import type { GlobalSearchResponse } from "./global";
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

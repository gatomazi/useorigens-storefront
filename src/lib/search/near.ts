import "server-only";
import { getCatalog } from "../catalog/repository";
import centroids from "../../../data/geo/centroides.json";
import { localitiesOfRegion } from "../geo/localities";
import type { RegionSlug } from "../geo/regions";
import type { CentroidRow } from "../geo/centroids";
import { resolveCity } from "../catalog/resolver";
import type { NearPayload, NearRow } from "./near-you";

/**
 * The region's slice of the municipalities' centroid table, with the names a card needs, for "Perto de você" (src/lib/search/near-you.ts). The same for
 * everybody (no visitor data in or out), so the browser may keep it for a day. Only municipalities that HAVE products (a place without a shirt is never
 * suggested) and that the table has a centroid for; the Federal District's administrative regions have none and Brasília answers for all of them.
 */
const memo = new Map<RegionSlug, { key: string; value: NearPayload }>();

export function nearPayload(region: RegionSlug): NearPayload {
  const catalog = getCatalog();
  const key = String(catalog.syncedAt);
  const known = memo.get(region);
  if (known && known.key === key) return known.value;
  // No catalog at all (a build without data): every municipality of the region, never an empty answer for that reason.
  const covered = catalog.coveredLocalityIds(region);
  const table = centroids.municipios as unknown as Record<string, CentroidRow>;
  const cities: NearRow[] = localitiesOfRegion(region).flatMap((l) => {
    const row = l.type === "municipality" ? table[l.id] : undefined;
    return row && (covered.size === 0 || covered.has(l.id)) ? [[l.id, l.name, l.uf, l.slug, row[0], row[1], row[2]] as const] : [];
  });
  const value: NearPayload = { v: 1, region, geradoEm: String(centroids.geradoEm ?? ""), cities };
  memo.set(region, { key, value });
  return value;
}

const INK_PRODUCT_IMAGES = "https://gcp-images.majestic.ink.rsvcloud.com/images/product_v2/";

/**
 * The photo of a city's shirt for the "Perto de você" card: the primary design of the city's first style (what its own page leads with), read from the
 * city page's data. NOT from the search: the store can leave the cities' designs out of the search ("Estampas de cidade na busca"), and then a search for
 * the city's name answers with its caneca or its ecobag. Only an INK product photo (the one host the sheet draws); null when the city has none.
 */
export function nearCityPhoto(region: RegionSlug, uf: string, slug: string): string | null {
  const image = resolveCity(region, uf.toUpperCase(), slug)?.families[0]?.primary.imageUrl;
  return typeof image === "string" && image.startsWith(INK_PRODUCT_IMAGES) ? image : null;
}

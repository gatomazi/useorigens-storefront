import "server-only";
import type { RegionSlug } from "../geo/regions";
import type { NavItemData } from "../site-config/navigation";
import { isArticleOfRegion } from "./region";
import { readUmaPencaSnapshot } from "./snapshot";
import { ARTICLE_KIND_LABELS, ARTICLE_KINDS, articlePagePath, type UmaPencaSnapshot } from "./types";

let memo: { snapshot: UmaPencaSnapshot; byRegion: Map<string, NavItemData[]> } | null = null;

/**
 * The entries of the "Artigos" menu: one per Uma Penca kind the region has at least one article of (Canecas, Ecobags), in the kinds' own order,
 * each leading to its own page (`/<region>/canecas`). A kind with nothing in the region is left out, so no entry ever leads to a 404. Memoised per
 * snapshot: the header asks on every page, and the snapshot only changes when the sync writes it.
 * `read` is only ever overridden by tests.
 */
export function articleNavItems(region: RegionSlug, read: () => UmaPencaSnapshot | null = readUmaPencaSnapshot): NavItemData[] {
  const snapshot = read();
  if (!snapshot) return [];
  if (memo?.snapshot !== snapshot) memo = { snapshot, byRegion: new Map() };
  const cached = memo.byRegion.get(region);
  if (cached) return cached;
  const items = ARTICLE_KINDS.filter((kind) => snapshot.articles.some((a) => a.kind === kind && isArticleOfRegion(a, region))).map((kind) => ({ label: ARTICLE_KIND_LABELS[kind].plural, href: articlePagePath(region, kind) }));
  memo.byRegion.set(region, items);
  return items;
}

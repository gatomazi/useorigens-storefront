import "server-only";
import type { RegionSlug } from "../geo/regions";
import type { NavItemData } from "../site-config/navigation";
import { isArticleOfRegion } from "./region";
import { readUmaPencaSnapshot } from "./snapshot";
import { ARTICLE_KIND_LABELS, ARTICLE_KINDS, articlePagePath, type UmaPencaSnapshot } from "./types";

export type ArticleThumb = { name: string; href: string; imageUrl: string };

let memo: { snapshot: UmaPencaSnapshot; byRegion: Map<string, NavItemData[]>; thumbs: Map<string, ArticleThumb[]> } | null = null;

/**
 * The entries of the "Artigos" menu: one per Uma Penca kind the region has at least one article of (Canecas, Ecobags), in the kinds' own order,
 * each leading to its own page (`/<region>/canecas`). A kind with nothing in the region is left out, so no entry ever leads to a 404. Memoised per
 * snapshot: the header asks on every page, and the snapshot only changes when the sync writes it.
 * `read` is only ever overridden by tests.
 */
export function articleNavItems(region: RegionSlug, read: () => UmaPencaSnapshot | null = readUmaPencaSnapshot): NavItemData[] {
  const snapshot = read();
  if (!snapshot) return [];
  if (memo?.snapshot !== snapshot) memo = { snapshot, byRegion: new Map(), thumbs: new Map() };
  const cached = memo.byRegion.get(region);
  if (cached) return cached;
  const items = ARTICLE_KINDS.filter((kind) => snapshot.articles.some((a) => a.kind === kind && isArticleOfRegion(a, region))).map((kind) => ({ label: ARTICLE_KIND_LABELS[kind].plural, href: articlePagePath(region, kind) }));
  memo.byRegion.set(region, items);
  return items;
}

/**
 * Pictures for the "Artigos" group of the big menu: the region's articles' photos, one kind after the other (a caneca, an ecobag, a caneca…) so the strip is never
 * all mugs, each leading to its KIND's page (`/<region>/canecas`), never straight to the Uma Penca store: the page opens with the notice that the purchase is
 * separate. At most `limit`; none when the region has no article. Memoised per snapshot like `articleNavItems`.
 */
export function articleThumbs(region: RegionSlug, limit = 14, read: () => UmaPencaSnapshot | null = readUmaPencaSnapshot): ArticleThumb[] {
  const snapshot = read();
  if (!snapshot) return [];
  if (memo?.snapshot !== snapshot) memo = { snapshot, byRegion: new Map(), thumbs: new Map() };
  const key = `${region}:${limit}`;
  const cached = memo.thumbs.get(key);
  if (cached) return cached;
  const byKind = ARTICLE_KINDS.map((kind) => snapshot.articles.filter((a) => a.kind === kind && a.imageUrl && isArticleOfRegion(a, region)));
  const out: ArticleThumb[] = [];
  for (let i = 0; out.length < limit && byKind.some((list) => i < list.length); i++) {
    byKind.forEach((list, k) => {
      const article = list[i];
      if (article && out.length < limit) out.push({ name: article.title, href: articlePagePath(region, ARTICLE_KINDS[k]), imageUrl: article.imageUrl });
    });
  }
  memo.thumbs.set(key, out);
  return out;
}

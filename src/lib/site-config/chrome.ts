import "server-only";
import { siteCollectionMenu } from "../catalog/collection-menu";
import { megaMenu, withArticles, type MegaMenuData } from "../catalog/mega-menu";
import { getCatalog } from "../catalog/repository";
import { citiesOfRegion } from "../geo/cities";
import { localitiesOfRegion, stateLocalityCounts, stateLocalityLabel } from "../geo/localities";
import type { RegionSlug } from "../geo/regions";
import { personalizeLinkOf } from "../customization/hub";
import { launchedRegions } from "../regions/launched";
import { articleNavItems, articleThumbs } from "../umapenca/nav";
import { siteConfigHomeEnabled } from "./flag";
import { readPublished } from "./published";
import { homeThemeCssVars, resolveNavigation, resolveTheme, themeCssVars, type NavItemData, type ResolvedNavigation, type ResolvedTheme } from "./navigation";
import { homeThemeOf, type HomeThemeName, type PublishedBundle, type ScopeDoc } from "./schema";
import { neutralThemeCssVars } from "./neutral-theme";
import type { CSSProperties } from "react";

/**
 * What the storefront header, the mobile menu and the region wrapper need, resolved on the SERVER from the PUBLISHED configuration (the local
 * published.json, cached by mtime: no database, no network, nothing per page view) and from the data that is really live: the launched
 * regions, the states of the region that have products and the collections of its menu that have a page. With the config-driven home off, or nothing published, the config is empty and the
 * result is the default menu hierarchy in the region's current colours.
 */
/** `homeTheme`: the theme of the region's home ("original" / "editorial"): the footer follows it. */
export type RegionChrome = { navigation: ResolvedNavigation; theme: ResolvedTheme; cssVars: Record<string, string>; homeTheme: HomeThemeName };

function publishedDocs(region: RegionSlug): { doc: ScopeDoc | undefined; global: ScopeDoc | undefined; media: PublishedBundle["media"] } {
  if (!siteConfigHomeEnabled()) return { doc: undefined, global: undefined, media: {} };
  const state = readPublished();
  // The seed is the fallback bundle, not a publication: only a real published release may theme or re-label anything.
  return state.source === "published" ? { doc: state.bundle.docs[region], global: state.bundle.docs.global, media: state.bundle.media } : { doc: undefined, global: undefined, media: {} };
}

/** UFs of the region with at least one product (a state without products has no page worth linking); `null` when nothing is covered at all (no catalog yet). */
export function coveredUfs(region: RegionSlug): string[] | null {
  const covered = getCatalog().coveredCityIds(region);
  if (covered.size === 0) return null;
  return [...new Set(citiesOfRegion(region).filter((c) => covered.has(c.id)).map((c) => c.uf))];
}

/** Per UF of the region, how many places with products it has, in the words the home uses ("399 cidades", "36 localidades"). */
function stateDetails(region: RegionSlug): Record<string, string> {
  const covered = getCatalog().coveredLocalityIds(region);
  const localities = localitiesOfRegion(region).filter((l) => covered.has(l.id));
  const out: Record<string, string> = {};
  for (const uf of new Set(localities.map((l) => l.uf))) out[uf] = stateLocalityLabel(stateLocalityCounts(localities.filter((l) => l.uf === uf)));
  return out;
}

export function regionChrome(region: RegionSlug): RegionChrome {
  const { doc, global, media } = publishedDocs(region);
  const theme = resolveTheme(region, doc, global);
  return {
    // "Personalize" is in the menu only while the personalization page has a card to show (never a link to an empty page).
    navigation: resolveNavigation({ region, doc, launched: launchedRegions(), coveredUfs: coveredUfs(region), collections: siteCollectionMenu(region, doc), articles: articleNavItems(region), stateDetails: stateDetails(region), ...personalizeLinkOf(doc, media, region) }),
    theme,
    cssVars: { ...themeCssVars(theme.configured, theme.effective), ...homeThemeCssVars(doc, theme.effective) },
    homeTheme: homeThemeOf(doc),
  };
}

/**
 * The desktop header's "Estampas" menu (catalog/mega-menu.ts), from the region's published document. Apart from `regionChrome` on purpose: the navigation the
 * INK Worker also reads (`/api/navbar`) does not carry it. Null = nothing to draw (no published document, no category with a page): the header keeps its
 * "Estados" and "Categorias" menus. `articles` (the navigation's own, title and visibility included) adds the "Artigos" group (`withArticles`); the search
 * suggestions pass none.
 */
export function regionMegaMenu(region: RegionSlug, states: readonly NavItemData[], articles: { label: string; items: readonly NavItemData[] } = { label: "", items: [] }): MegaMenuData | null {
  return withArticles(megaMenu(region, publishedDocs(region).doc, states), { ...articles, thumbs: articles.items.length > 0 ? articleThumbs(region) : [] });
}

/** The region's resolved palette alone (published configuration, same rules as the chrome): what the promotions button wears on both surfaces. */
export function regionPalette(region: RegionSlug): ResolvedTheme["effective"] {
  const { doc, global } = publishedDocs(region);
  return resolveTheme(region, doc, global).effective;
}

/** Published-only colours of pages outside any region. The regional global palette is deliberately not consulted. */
export function regionlessStyle(): CSSProperties {
  if (!siteConfigHomeEnabled()) return {};
  const state = readPublished();
  return state.source === "published" ? neutralThemeCssVars(state.bundle.docs.global.neutralTheme) as CSSProperties : {};
}

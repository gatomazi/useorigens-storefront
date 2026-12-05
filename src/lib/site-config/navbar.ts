import "server-only";
import { collectionMenuEntries, type MenuEntry } from "../catalog/collection-menu";
import { findCollection } from "../catalog/collections-file";
import { SITE_URL } from "../site";
import { collectionUrl } from "./sources";
import { readPublished } from "./published";
import { effectiveNavbarGroups } from "./navbar-groups";
import { regionChrome, regionMegaMenu } from "./chrome";
import type { MegaMenuData } from "../catalog/mega-menu";
import { homeBundle, siteConfigHomeEnabled } from "./flag";
import { hasStatesSection } from "./nav";
import { coveredByProducts, DEFAULT_CATEGORIES_BLOCK_LABEL, headerBarItems, JOURNEY_HASH, regionPath, type NavBlockData, type NavItemData } from "./navigation";
import { MAX_NAVBAR_GROUP, type CollectionRef, type MenuHighlightColors, type ScopeDoc } from "./schema";
import { REGIONS, STATE_NAMES, type RegionSlug } from "../geo/regions";
import { storeForRegion } from "../catalog/commerce-mode";

/**
 * The lean, PUBLIC navbar configuration the Worker turns into the header it draws on the INK product pages: the region's collection menu (`top` on the
 * bar, `more` = "Demais categorias"), plus the fixed states of the region for the "Regiões" menu. Nothing else of
 * the CMS is exposed; logo, "Cidades" and the search route are constants of the Worker's per-store config, so a menu change never needs a Worker deploy.
 *
 * Every entry is re-checked at read time against the synced INK collections, not just when it was picked: a collection is listed only if it is PUBLIC on INK
 * (it has a real page), has products in the catalog and a valid slug. One that later becomes internal or empties out silently drops out of the payload
 * (the owner's choice stays in the CMS document). No collection has a special role: "Novidades" is just a name.
 */
export type NavbarEntry = { id: number; title: string; slug: string; url: string; order: number };
export type NavbarState = { uf: string; name: string; path: string };
/** `moreLabel` only once the region has its collection menu: the name the owner gave "Categorias" (Navegação), for the Worker's dropdown. */
export type NavbarConfig = { v: 2; region: RegionSlug; states: NavbarState[]; top: NavbarEntry[]; more: NavbarEntry[]; moreLabel?: string; site?: NavbarSite };

/** One link of the site's own menus, with an absolute address on the site (`url`) and what the site draws with it. */
export type NavbarSiteLink = { label: string; url: string; badge?: string; detail?: string; highlight?: MenuHighlightColors };
/**
 * The site's header exactly as the storefront draws it (`SiteChrome`), so the INK header can be the same instead of a second list kept by hand:
 * "Sua cidade" (`journey`, a link that opens the journey on arrival), "Estados" (`states`, and `statesMore` = "Ver estados" when the home has the chooser),
 * "Categorias" (`categoriesLabel` + `categories`, the bar's collections included, with their descriptions), the bar's links (`bar`, the highlighted ones
 * with their colours) and, for the phone menu, the menu's blocks in the order and with the titles the CMS published (`blocks`).
 * Added beside `top`/`more` on purpose: a Worker that does not know `site` keeps drawing its own layout from those, untouched.
 */
export type NavbarSite = {
  journey: { label: string; menuLabel: string; url: string };
  states: NavbarSiteLink[];
  statesMore?: string;
  categoriesLabel: string;
  categories: NavbarSiteLink[];
  bar: NavbarSiteLink[];
  blocks: { kind: NavBlockData["kind"]; label: string; items: NavbarSiteLink[] }[];
  /**
   * The "Artigos" dropdown (Canecas, Ecobags: one page each), only when there is something to choose from (two or more kinds). The Worker draws it, and
   * its phone-menu block, from this field: the links are NOT in `bar` nor in `blocks` (which never carries the kind "articles": `normalizeSite` refuses it
   * in the input). A single kind is not a dropdown: it is a plain link, in `bar` and in "Comprar", and this field is absent.
   */
  articles?: { label: string; items: NavbarSiteLink[] };
  /**
   * The big "Produtos" menu (catalog/mega-menu.ts) as the Worker draws it on the phone: categories with what is inside them, the occasions strip and the
   * rows of the old "Comprar" block that Produtos does not cover. ADDED beside the rest: a Worker that does not know `mega` ignores it and keeps the
   * blocks, "Categorias" and "Estados" it always drew; one that does draws Produtos instead of them.
   */
  mega?: NavbarMega;
};

/** A picture of the phone's "Em destaque" row: where it leads (a product on INK or a page of the site) and the small image from the site's optimizer. */
export type NavbarMegaThumb = { name: string; url: string; image: string };
/** A best seller of a category with nothing inside it, as the desktop of the INK draws it: its INK page, the small photo, the price (the old one only on sale). */
export type NavbarMegaProduct = { id: string; name: string; url: string; image: string; price?: string; listPrice?: string };
export type NavbarMegaPlace = { uf: string; label: string; url: string; detail?: string; cities: NavbarSiteLink[] };
/** `kind` "places": the states with some cities (`places`); "collection": what is inside the category (`subcategories`). `url` null: a group with no page of its own. */
export type NavbarMegaCategory = { id: string; kind: "places" | "collection"; label: string; url: string | null; detail?: string; subcategories: NavbarSiteLink[]; places: NavbarMegaPlace[]; thumbs: NavbarMegaThumb[]; /** Optional for the Worker: absent or broken = the panel without cards. */ best?: NavbarMegaProduct[]; bestRanked?: boolean };
export type NavbarMega = { label: string; categories: NavbarMegaCategory[]; strip: NavbarSiteLink[]; extra: NavbarSiteLink[] };

/** Pictures per category sent to the Worker: a phone row to swipe needs a handful, and the whole payload is read on every page of the INK. */
const MEGA_THUMBS = 8;
/** Best-seller cards per category sent to the Worker (the desktop of the INK draws up to six). */
const MEGA_BEST = 6;
/** The small image of a product, from the site's own image optimizer (INK's photos are 800 px wide): 256 px is a 112 px picture on a 2x screen. */
const thumbImage = (imageUrl: string, origin: string): string => `${origin}/_next/image?url=${encodeURIComponent(imageUrl)}&w=256&q=70`;

/** The "Produtos" menu as the Worker reads it: every address absolute (a path of the site gets the site's origin), nothing the page needs only for tracking. Pure. */
export function megaForWorker(menu: MegaMenuData, extra: readonly NavItemData[], origin: string = siteOrigin()): NavbarMega {
  const address = (href: string) => (href.startsWith("/") ? `${origin}${href}` : href);
  const link = (l: { label: string; href: string; detail?: string }): NavbarSiteLink => ({ label: l.label, url: address(l.href), ...(l.detail ? { detail: l.detail } : {}) });
  return {
    label: menu.label,
    categories: menu.categories.map((c) => ({
      id: c.id,
      kind: c.kind,
      label: c.label,
      url: c.href ? address(c.href) : null,
      ...(c.detail ? { detail: c.detail } : {}),
      subcategories: c.kind === "collection" ? c.subcategories.map(link) : [],
      places: c.kind === "places" ? c.places.map((p) => ({ uf: p.uf, label: p.label, url: address(p.href), ...(p.detail ? { detail: p.detail } : {}), cities: p.cities.map(link) })) : [],
      thumbs: c.thumbs.slice(0, MEGA_THUMBS).map((t) => ({ name: t.name.slice(0, 80), url: address(t.href), image: thumbImage(t.imageUrl, origin) })),
      ...(c.kind === "collection" && c.best.length > 0
        ? {
            best: c.best.slice(0, MEGA_BEST).map((p) => ({ id: p.id, name: p.name.slice(0, 80), url: p.href, image: thumbImage(p.imageUrl, origin), ...(p.price ? { price: p.price } : {}), ...(p.listPrice ? { listPrice: p.listPrice } : {}) })),
            bestRanked: c.bestRanked,
          }
        : {}),
    })),
    strip: menu.strip.map(link),
    extra: extra.map(siteLink),
  };
}

const sameHref = (items: NavItemData[]): NavItemData[] => items.filter((item, i) => items.findIndex((o) => o.href === item.href) === i);

/**
 * The phone menu's blocks as the Worker's header knows them. The Worker refuses a block kind it does not know (and then drops the WHOLE `site`), so the
 * "articles" block never goes out as a block: as a dropdown (`dropdown`: two or more kinds) the Worker builds it from `site.articles` and the block leaves
 * here; a single kind is a plain link, folded into "Comprar" (`primary`), or taking its place when "Comprar" is hidden.
 */
export function workerBlocks(blocks: readonly NavBlockData[], dropdown: boolean): NavBlockData[] {
  const articles = blocks.find((b) => b.kind === "articles");
  if (!articles) return [...blocks];
  if (dropdown) return blocks.filter((b) => b !== articles);
  const primary = blocks.find((b) => b.kind === "primary");
  if (!primary) return blocks.map((b) => (b === articles ? { ...b, kind: "primary" as const } : b));
  return blocks.filter((b) => b !== articles).map((b) => (b === primary ? { ...b, items: sameHref([...b.items, ...articles.items]) } : b));
}

/**
 * The Worker refuses a body over 64 KiB (`MAX_CHARS` of its gateway) and then draws NOTHING from the site: the whole navbar is lost, not one field. The big
 * menu's pictures and cards are the only things that can grow, so past this size they go, the cards first, then the pictures: a leaner menu beats no menu.
 */
export const NAVBAR_BUDGET = 52_000;
export function withinBudget(config: NavbarConfig, size: (value: unknown) => number = (value) => JSON.stringify(value).length): NavbarConfig {
  const site = config.site;
  const mega = site?.mega;
  if (!site || !mega || size(config) <= NAVBAR_BUDGET) return config;
  const leaner = (dropPictures: boolean): NavbarConfig => {
    const categories = mega.categories.map((category) => {
      const copy: NavbarMegaCategory = { ...category, ...(dropPictures ? { thumbs: [] } : {}) };
      delete copy.best;
      delete copy.bestRanked;
      return copy;
    });
    return { ...config, site: { ...site, mega: { ...mega, categories } } };
  };
  const noCards = leaner(false);
  return size(noCards) <= NAVBAR_BUDGET ? noCards : leaner(true);
}

export function publicNavbar(region: RegionSlug): NavbarConfig {
  const doc = readPublished().bundle.docs[region];
  const states = REGIONS[region].ufs.map((uf) => ({ uf, name: STATE_NAMES[uf], path: `/${region}/${uf.toLowerCase()}` }));
  const base = doc?.collections?.menu ? menuNavbar(region, doc, states) : legacyNavbar(region, doc, states);
  return withinBudget({ ...base, site: siteNavbar(region) });
}

const siteOrigin = () => SITE_URL.replace(/\/$/, "");
/** A path of the site becomes its full address; anything else (already absolute) stays as it is. */
const siteAddress = (href: string): string => (href.startsWith("/") ? `${siteOrigin()}${href}` : href);
const siteLink = (item: NavItemData): NavbarSiteLink => ({
  label: item.label,
  url: siteAddress(item.href),
  ...(item.badge ? { badge: item.badge } : {}),
  ...(item.detail ? { detail: item.detail } : {}),
  ...(item.highlight ? { highlight: item.highlight } : {}),
});

/** The site's header, from the same resolution the storefront header uses (`regionChrome`), as full addresses on the site. */
function siteNavbar(region: RegionSlug): NavbarSite {
  const { navigation } = regionChrome(region);
  // Two or more kinds: the Artigos dropdown (the header draws one link for a single kind, and so does the Worker).
  const dropdown = navigation.articles.length > 1;
  // The document the site header reads for "Ver estados" (SiteChrome's headerDoc): none while the config-driven home is off.
  const doc = siteConfigHomeEnabled() ? homeBundle().docs[region] : undefined;
  // The same big menu the site draws (only while the owner shows "Categorias" and there is something to draw).
  const mega = navigation.categories.length > 0 ? regionMegaMenu(region, navigation.states, { label: navigation.articlesLabel, items: navigation.articles }) : null;
  return {
    journey: { label: "Sua cidade", menuLabel: "Encontre aqui a sua cidade", url: siteAddress(`${regionPath(region)}${JOURNEY_HASH}`) },
    states: navigation.states.map(siteLink),
    ...(navigation.states.length > 0 && hasStatesSection(doc) ? { statesMore: siteAddress(`${regionPath(region)}#estados`) } : {}),
    categoriesLabel: navigation.categoriesLabel,
    categories: navigation.categories.map(siteLink),
    bar: (dropdown ? headerBarItems(navigation) : sameHref([...headerBarItems(navigation), ...navigation.articles])).map(siteLink),
    blocks: workerBlocks(navigation.blocks, dropdown).map((b) => ({ kind: b.kind, label: b.label, items: b.items.map(siteLink) })),
    ...(dropdown ? { articles: { label: navigation.articlesLabel, items: navigation.articles.map(siteLink) } } : {}),
    // The rows the phone's "Produtos" adds: the pages the big menu does not cover (the "Comprar" block goes). The articles (Canecas, Ecobags) are a GROUP of the big
    // menu now, whatever their number; `site.articles` and the bar stay as they were for the desktop of INK and for a Worker that predates the group, which keeps drawing
    // its own "Artigos" until it is updated (the new one skips its block when the menu already carries every one of its links).
    ...(mega ? { mega: megaForWorker(mega, sameHref(navigation.primary.filter((item) => !coveredByProducts(item.href)))) } : {}),
  };
}

/**
 * The region's collection menu, as the Worker reads it: only collections with an INK page and products (the Worker links by INK slug), the bar in the
 * owner's order, "Demais categorias" = the rest of "Categorias" in INK's order (never one that is on the bar: the Worker refuses the payload otherwise).
 * `url` is our page of the collection when the region has one, so the Worker can send the visitor back to the site.
 */
function menuNavbar(region: RegionSlug, doc: ScopeDoc, states: NavbarState[]): NavbarConfig {
  const { top, more } = collectionMenuEntries(region, doc);
  const entries = (list: MenuEntry[]): NavbarEntry[] =>
    list
      .filter((e) => e.inkUrl)
      .slice(0, MAX_NAVBAR_GROUP)
      .map((e, i) => ({ id: e.record.id, title: e.record.name, slug: e.record.slug, url: e.pagePath ? `${SITE_URL.replace(/\/$/, "")}${e.pagePath}` : e.inkUrl!, order: i + 1 }));
  const bar = entries(top);
  const onBar = new Set(bar.map((e) => e.id));
  const rest = entries(more.filter((e) => !onBar.has(e.record.id)));
  return { v: 2, region, states, top: bar, more: rest, moreLabel: doc.navigation?.categoriesBlock?.label ?? DEFAULT_CATEGORIES_BLOCK_LABEL };
}

/** A document from before the collection menu: exactly what the Worker always received (the older INK navbar choice, INK links). */
function legacyNavbar(region: RegionSlug, doc: ScopeDoc | undefined, states: NavbarState[]): NavbarConfig {
  // The region's store under the effective commerce mode: in single-store mode a published ref to use-norte/use-centro is dropped (its
  // collection does not exist in the single store and its URL would send the buyer to the old store) until the CMS is re-pointed.
  const store = storeForRegion(region);
  const { groups, legacy } = effectiveNavbarGroups(doc);

  const resolve = (refs: readonly CollectionRef[]): NavbarEntry[] => {
    const found = refs
      .filter((ref) => ref.store === store)
      .flatMap((ref) => {
        const record = findCollection(ref.store, ref.collectionId);
        // collectionUrl doubles as the slug validator: null for an invalid slug or a store without a verified public pattern.
        const url = record && record.isAvailable && record.matchedCount >= 1 ? collectionUrl(store, record.slug) : null;
        return record && url ? [{ record, url }] : [];
      });
    // A document from before the groups existed kept INK's own menu order for its flat list; new documents keep the owner's order exactly as listed.
    if (legacy) found.sort((a, b) => a.record.position - b.record.position || a.record.id - b.record.id);
    return found.slice(0, MAX_NAVBAR_GROUP).map(({ record, url }, i) => ({ id: record.id, title: record.name, slug: record.slug, url, order: i + 1 }));
  };

  const top = resolve(groups.top);
  const topIds = new Set(top.map((e) => e.id));
  const more = resolve(groups.more).filter((e) => !topIds.has(e.id)).map((e, i) => ({ ...e, order: i + 1 })); // defensive: never on both
  return { v: 2, region, states, top, more };
}

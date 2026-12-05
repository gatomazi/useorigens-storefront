import "server-only";
import { STATE_NAMES, type CommerceStoreKey, type RegionSlug } from "../geo/regions";
import { normalizeText } from "../geo/text";
import { MEGA_ARTICLES_ID, type NavItemData } from "../site-config/navigation";
import { arrangementOf, enabledInternalIds } from "../site-config/collections-enabled";
import type { CollectionRef, ProductsMenuPlace, ScopeDoc } from "../site-config/schema";
import { collectionPagePath } from "../site-config/sources";
import { journeyPicks } from "./city-journey";
import type { CollectionRecord } from "./collections";
import { collectionPageLookup, collectionPageSlug, stateCategoryCollections } from "./collection-source";
import { productSalesUnits } from "../podio/server";
import { getStoreCollections } from "./collections-file";
import { storeForRegion } from "./commerce-mode";
import { getCatalog } from "./repository";
import { resolveCity } from "./resolver";

/**
 * The big "Produtos" menu of the desktop header, as plain data (the header draws it; nothing here knows about the page).
 *   category     the region's state-page categories (`stateCategoryCollections`), in its order: the owner's "pais principais". The one made of city
 *                designs ("Seu Lugar") is not a list of collections: its panel is the region's states and, under each, a few cities (`places`).
 *   inside       every other PUBLIC collection of the store that can link, except the ones named "ZZ…" (INK segmentations that only exist to navigate:
 *                never in this menu, whoever put them anywhere) and the ones named after a state (their panel is "Seu Lugar"'s). The owner decides where
 *                each one sits (`collections.productsMenu`, panel "Menu"): inside a category, in the strip under the panel, or out of the menu. What
 *                the owner has not decided is placed on its own: the strip for the collections of `STRIP_SLUGS`, otherwise inside the category it shares
 *                the most products with (all the region's products, not one state's), and "Mais coleções" when it shares none, so a new collection is
 *                never left out of the menu. A decision that points to something that is no longer a category falls back to automatic.
 *   thumbs       under the panel, the active category's products (or, for the cities, a design of each city listed), as small pictures that turn.
 *
 * SKETCH: the strip's automatic members are a fixed list of slugs (`STRIP_SLUGS`) and the label is a constant. Nothing here adds a block `kind` to the
 * navigation the INK Worker reads (`/api/navbar` is untouched).
 */
export type MegaLink = { label: string; href: string; detail?: string };
export type MegaThumb = { name: string; href: string; imageUrl: string };
/** A product shown as a small card inside a category: its photo, name and price (`listPrice` only while it is on sale). Leads to its INK page. */
export type MegaProduct = { id: string; name: string; href: string; imageUrl: string; price: string | null; listPrice?: string };
export type MegaPlace = { uf: string; label: string; href: string; detail?: string; cities: MegaLink[]; trackState?: { state: string; region: string } };
export type MegaCategory =
  | { kind: "places"; id: string; label: string; href: string; detail?: string; places: MegaPlace[]; thumbs: MegaThumb[] }
  /** `href` null: the group has no page of its own ("Mais coleções"), it only holds the collections that belong to no category. */
  | { kind: "collection"; id: string; label: string; href: string | null; detail?: string; subcategories: MegaLink[]; thumbs: MegaThumb[]; best: MegaProduct[]; bestRanked: boolean };
export type MegaMenuData = { label: string; categories: MegaCategory[]; strip: MegaLink[] };

export const MEGA_LABEL = "Produtos";
/** The collections that are not a kind of print (an occasion, a public, a curation) and the owner has not placed: the line under the open menu, in this order. */
export const STRIP_SLUGS: readonly string[] = ["novidades", "kids", "natal", "a-moda-daqui"];
export const OTHERS_ID = "mais-colecoes";
export const OTHERS_LABEL = "Mais coleções";
/** Cities shown under each state of "Seu Lugar" (the region's curated showcase, capitals first; the rest is one click away on the state page). */
const CITIES_PER_STATE = 6;
/** Pictures in the turning strip: enough to fill the panel's width twice over, few enough to be light in the HTML of every page. */
const THUMBS = 14;
/** Small product cards in a category with nothing inside (the compact menu shows the first four of them). */
const BEST_SHOWN = 6;
/** How many members of a subcategory are tested against the categories: enough to tell where it belongs, never a 50k-product internal list. */
const OVERLAP_SAMPLE = 2000;

/** A category made of city designs (not of collections): its panel is the region's states. */
const isPlaces = (c: CollectionRecord): boolean => c.cityDesignCount > c.merchCount;
/** "ZZ - SU - ORIG - RS": segmentations that exist only to navigate in INK. Never offered, never shown, wherever they came from. */
export const isNavigationOnly = (c: Pick<CollectionRecord, "name">): boolean => /^zz\b/i.test(c.name.trim());
const stateNames = new Set(Object.values(STATE_NAMES).map(normalizeText));
const namedAfterState = (c: Pick<CollectionRecord, "name">): boolean => stateNames.has(normalizeText(c.name));

const memberSets = new WeakMap<CollectionRecord, Set<string>>();
const membersOf = (c: CollectionRecord): Set<string> => {
  let set = memberSets.get(c);
  if (!set) memberSets.set(c, (set = new Set(c.allMemberIds ?? c.memberIds)));
  return set;
};

const parentMemo = new WeakMap<CollectionRecord, Map<string, number>>();
/**
 * The index (in `categories`) of the category a collection shares the most products with, or -1 when it shares none. Kept per (record, categories): the
 * header asks on every page and the answer only changes with the synced collections (a new record), so it dies with them.
 */
function parentOf(sub: CollectionRecord, categories: readonly CollectionRecord[]): number {
  const key = categories.map((c) => c.id).join(",");
  let byKey = parentMemo.get(sub);
  if (!byKey) parentMemo.set(sub, (byKey = new Map()));
  const known = byKey.get(key);
  if (known !== undefined) return known;
  const sets = categories.map((c) => (isPlaces(c) ? null : membersOf(c)));
  const counts = categories.map(() => 0);
  for (const id of (sub.allMemberIds ?? sub.memberIds).slice(0, OVERLAP_SAMPLE)) sets.forEach((set, k) => { if (set?.has(id)) counts[k] += 1; });
  const best = Math.max(0, ...counts);
  const index = best > 0 ? counts.indexOf(best) : -1;
  byKey.set(key, index);
  return index;
}

type Placement = { kind: "inside"; category: CollectionRecord } | { kind: "strip" } | { kind: "none" } | { kind: "others" };
type Plan = {
  store: CommerceStoreKey;
  link: (c: CollectionRecord) => MegaLink | null;
  /** The menu's categories (links it can draw), in order, and which of them can hold collections. */
  categories: CollectionRecord[];
  parents: CollectionRecord[];
  /** Every other public collection that can link, in INK's menu order, with where it sits and whether the owner decided that. */
  candidates: { record: CollectionRecord; placement: Placement; choice: ProductsMenuPlace["place"] | "auto" }[];
};

function planOf(region: RegionSlug, doc: ScopeDoc, filePath?: string): Plan | null {
  const store = storeForRegion(region);
  const records = getStoreCollections(store, filePath)?.collections;
  if (!records) return null;
  const notes = new Map((doc.collections?.descriptions ?? []).map((d) => [`${d.store}:${d.collectionId}`, d.text]));
  const link = (c: CollectionRecord): MegaLink | null => {
    const slug = collectionPageSlug(doc, store, c.id, filePath);
    const detail = notes.get(`${store}:${c.id}`);
    return slug ? { label: c.name, href: collectionPagePath(region, slug), ...(detail ? { detail } : {}) } : null;
  };
  const categories = stateCategoryCollections(region, doc, filePath).records.filter((c) => !isNavigationOnly(c) && link(c));
  const parents = categories.filter((c) => !isPlaces(c));
  const categoryIds = new Set(categories.map((c) => c.id));
  const chosen = new Map((doc.collections?.productsMenu ?? []).filter((p) => p.store === store).map((p) => [p.collectionId, p.place]));
  const candidates = [...records]
    .filter((c) => c.isAvailable && !c.needsResync && !isNavigationOnly(c) && !namedAfterState(c) && !categoryIds.has(c.id) && link(c))
    .sort((a, b) => a.position - b.position || a.id - b.id)
    .map((record) => {
      const choice = chosen.get(record.id) ?? "auto";
      const placement = ((): Placement => {
        if (choice === "none") return { kind: "none" };
        if (choice === "strip") return { kind: "strip" };
        const holder = typeof choice === "number" ? parents.find((p) => p.id === choice) : undefined;
        if (holder) return { kind: "inside", category: holder };
        if (STRIP_SLUGS.includes(record.slug)) return { kind: "strip" };
        const k = parentOf(record, parents);
        return k < 0 ? { kind: "others" } : { kind: "inside", category: parents[k] };
      })();
      return { record, placement, choice: stillPoints(choice, parents) ? choice : "auto" } satisfies Plan["candidates"][number];
    });
  return { store, link, categories, parents, candidates };
}

/** A decision is only kept while it still points somewhere: a category that is no longer one is as if the owner had not decided. */
const stillPoints = (choice: ProductsMenuPlace["place"] | "auto", parents: readonly CollectionRecord[]): boolean => (typeof choice === "number" ? parents.some((p) => p.id === choice) : true);

/**
 * For the panel's "Menu" screen: the menu's parents (the state-page categories that can hold collections) and, for every collection that can be placed, the
 * owner's decision (`auto` when there is none) and where it ends up right now.
 */
export type ProductsMenuRow = { ref: CollectionRef; name: string; choice: ProductsMenuPlace["place"] | "auto"; where: "inside" | "strip" | "none" | "others"; inside: string | null; /** The short description shown under its name in the menu (`collections.descriptions`), if any. */ note: string | null };
export function productsMenuOverview(region: RegionSlug, doc: ScopeDoc, filePath?: string): { parents: { id: number; name: string }[]; rows: ProductsMenuRow[] } | null {
  const plan = planOf(region, doc, filePath);
  if (!plan) return null;
  return {
    parents: plan.parents.map((p) => ({ id: p.id, name: p.name })),
    rows: plan.candidates.map(({ record, placement, choice }) => ({ ref: { store: plan.store, collectionId: record.id }, name: record.name, choice, where: placement.kind, inside: placement.kind === "inside" ? placement.category.name : null, note: plan.link(record)?.detail ?? null })),
  };
}

// ── The strip of pictures ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * The pictures are decoration on every page of the site: a failure to read them must leave the menu without the strip, never take the header down.
 * Products of a collection: as its page lists them (the region's arrangement, hidden ones out), the first few. Never the whole 176 k-member list.
 */
function collectionThumbs(region: RegionSlug, doc: ScopeDoc, store: CommerceStoreKey, c: CollectionRecord, filePath?: string): MegaThumb[] {
  try {
    const lookup = collectionPageLookup((s) => getCatalog().productsOfStore(s), (s) => enabledInternalIds(doc, s), filePath, (source) => arrangementOf(doc, source.store, source.collectionId, source), region);
    const found = lookup({ kind: "ink-category", store, collectionId: c.id, order: "category", limit: THUMBS }, 1);
    return found.status === "ok" ? found.items.filter((i) => i.imageUrl && i.href).map((i) => ({ name: i.name, href: i.href, imageUrl: i.imageUrl })) : [];
  } catch {
    return [];
  }
}

/**
 * The best sellers of a collection, as small cards with their price, for a category with NO collection inside (its panel would be one lonely block). As the
 * collection's own page lists them: the region's arrangement first when the owner set one, otherwise by what sold in the last 30 days (the pódio, else INK's
 * cumulative count). `ranked` says whether sales were known: without them the cards are the collection's first products, and the menu calls them "Em destaque".
 * Never the whole list; a failure to read leaves the panel as it was.
 */
function collectionBest(region: RegionSlug, doc: ScopeDoc, store: CommerceStoreKey, c: CollectionRecord, filePath?: string): { best: MegaProduct[]; ranked: boolean } {
  try {
    const sales = productSalesUnits(region);
    const lookup = collectionPageLookup((s) => getCatalog().productsOfStore(s), (s) => enabledInternalIds(doc, s), filePath, (source) => arrangementOf(doc, source.store, source.collectionId, source), region, sales);
    const found = lookup({ kind: "ink-category", store, collectionId: c.id, order: "category", limit: BEST_SHOWN, sort: "best-selling" }, 1);
    if (found.status !== "ok") return { best: [], ranked: false };
    const best = found.items.filter((i) => i.imageUrl && i.href).map((i): MegaProduct => ({ id: i.id, name: i.name, href: i.href, imageUrl: i.imageUrl, price: i.price, ...(i.listPrice ? { listPrice: i.listPrice } : {}) }));
    return { best, ranked: sales !== null };
  } catch {
    return { best: [], ranked: false };
  }
}

/** One design of each city listed under the states, taking turns between the states so the strip does not open with one state only. */
function cityThumbs(region: RegionSlug, places: readonly MegaPlace[], picks: readonly { name: string; uf: string; slug: string }[]): MegaThumb[] {
  try {
    const byState = places.map((p) => picks.filter((x) => x.uf === p.uf).slice(0, CITIES_PER_STATE));
    const turns = Math.max(0, ...byState.map((l) => l.length));
    const out: MegaThumb[] = [];
    for (let i = 0; i < turns && out.length < THUMBS; i += 1) {
      for (const list of byState) {
        const pick = list[i];
        const city = pick ? resolveCity(region, pick.uf, pick.slug) : null;
        const image = city?.families[0]?.primary.imageUrl;
        if (pick && image && out.length < THUMBS) out.push({ name: `${pick.name} · ${pick.uf}`, href: `/${region}/${pick.uf.toLowerCase()}/${pick.slug}`, imageUrl: image });
      }
    }
    return out;
  } catch {
    return [];
  }
}

// ── The menu ────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

const menuMemo = new WeakMap<ScopeDoc, { records: unknown; products: unknown; signature: string; value: MegaMenuData | null }>();

export function megaMenu(region: RegionSlug, doc: ScopeDoc | undefined, states: readonly NavItemData[], filePath?: string): MegaMenuData | null {
  if (!doc) return null;
  // The header asks on every page: the answer changes only with the published document, the synced collections, the catalog or the states listed.
  const store = storeForRegion(region);
  const signature = JSON.stringify([region, states.map((s) => [s.href, s.detail])]);
  const records = getStoreCollections(store, filePath)?.collections;
  const products = filePath ? null : (() => { try { return getCatalog().productsOfStore(store); } catch { return null; } })();
  const memo = filePath ? undefined : menuMemo.get(doc);
  if (memo && memo.records === records && memo.products === products && memo.signature === signature) return memo.value;
  const value = build(region, doc, states, filePath);
  if (!filePath) menuMemo.set(doc, { records, products, signature, value });
  return value;
}

/** What the articles' group says under its name (the article pages lead with the same fact: another store, another cart). */
const ARTICLES_DETAIL = "Compra à parte, pela Uma Penca";

/**
 * The "Artigos" group inside the big menu: one entry per kind of Uma Penca article the region has (Canecas, Ecobags, and what comes next), each leading to
 * its own page. `items` is `navigation.articles` and `label` is `navigation.articlesLabel`: so the owner's title, his "show/hide" switch of the Artigos block
 * (hidden = empty = no group) and a new kind appearing in the sync all reach the menu without anything listing the kinds here. `thumbs` are the articles' photos
 * (`articleThumbs`), each leading to its kind's page. Placed right before "Mais coleções" (the catch-all stays last), or last. Pure, and applied AFTER the
 * memoised `megaMenu()`: the menu is remembered per published document, and the articles change with the Uma Penca sync, not with the document.
 */
export function withArticles(menu: MegaMenuData | null, articles: { label: string; items: readonly NavItemData[]; thumbs?: readonly MegaThumb[] }): MegaMenuData | null {
  if (!menu || articles.items.length === 0 || menu.categories.some((c) => c.id === MEGA_ARTICLES_ID)) return menu;
  const group: MegaCategory = {
    kind: "collection",
    id: MEGA_ARTICLES_ID,
    label: articles.label,
    href: null,
    detail: ARTICLES_DETAIL,
    subcategories: articles.items.map((item): MegaLink => ({ label: item.label, href: item.href, detail: `${item.label} com as nossas estampas` })),
    thumbs: [...(articles.thumbs ?? [])],
    best: [],
    bestRanked: false,
  };
  const others = menu.categories.findIndex((c) => c.id === OTHERS_ID);
  const categories = [...menu.categories];
  categories.splice(others < 0 ? categories.length : others, 0, group);
  return { ...menu, categories };
}

function build(region: RegionSlug, doc: ScopeDoc, states: readonly NavItemData[], filePath?: string): MegaMenuData | null {
  const plan = planOf(region, doc, filePath);
  if (!plan || plan.categories.length === 0) return null;
  const { store, link, categories, candidates } = plan;

  const picks = journeyPicks(region, 40);
  const places: MegaPlace[] = states.map((s) => {
    const uf = s.trackState?.state ?? s.badge ?? s.label;
    const cities = picks.filter((p) => p.uf === uf).slice(0, CITIES_PER_STATE).map((p): MegaLink => ({ label: p.name, href: `${s.href}/${p.slug}` }));
    return { uf, label: s.label, href: s.href, ...(s.detail ? { detail: s.detail } : {}), cities, ...(s.trackState ? { trackState: s.trackState } : {}) };
  });

  const inside = new Map<number, MegaLink[]>();
  const orphans: MegaLink[] = [];
  const stripped: { link: MegaLink; order: number }[] = [];
  for (const { record, placement } of candidates) {
    const entry = link(record)!;
    if (placement.kind === "inside") inside.set(placement.category.id, [...(inside.get(placement.category.id) ?? []), entry]);
    else if (placement.kind === "others") orphans.push(entry);
    else if (placement.kind === "strip") stripped.push({ link: entry, order: STRIP_SLUGS.includes(record.slug) ? STRIP_SLUGS.indexOf(record.slug) : STRIP_SLUGS.length + record.position });
  }
  const strip = stripped.sort((a, b) => a.order - b.order).map((s) => s.link);

  const out: MegaCategory[] = categories.map((c) => {
    const entry = link(c)!;
    if (isPlaces(c) && places.length > 0) return { kind: "places", id: c.slug, ...entry, places, thumbs: cityThumbs(region, places, picks) };
    const subcategories = inside.get(c.id) ?? [];
    const { best, ranked } = subcategories.length === 0 ? collectionBest(region, doc, store, c, filePath) : { best: [], ranked: false };
    return { kind: "collection", id: c.slug, ...entry, subcategories, thumbs: collectionThumbs(region, doc, store, c, filePath), best, bestRanked: ranked };
  });
  if (orphans.length > 0) out.push({ kind: "collection", id: OTHERS_ID, label: OTHERS_LABEL, href: null, subcategories: orphans, thumbs: [], best: [], bestRanked: false });
  return { label: MEGA_LABEL, categories: out, strip };
}

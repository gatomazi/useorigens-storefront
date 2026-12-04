import "server-only";
import type { RegionSlug } from "../geo/regions";
import type { NavItemData } from "../site-config/navigation";
import type { ScopeDoc } from "../site-config/schema";
import { collectionPagePath } from "../site-config/sources";
import { journeyPicks } from "./city-journey";
import type { CollectionRecord } from "./collections";
import { collectionPageSlug, stateCategoryCollections, stateSubcategoryCollections } from "./collection-source";
import { getStoreCollections } from "./collections-file";
import { storeForRegion } from "./commerce-mode";

/**
 * The big "Estampas" menu of the desktop header, as plain data (the header draws it; nothing here knows about the page). It reads the SAME
 * three-level hierarchy as the state page (state-hierarchy.ts), so the menu and the page never disagree about what is a category and what is
 * inside it:
 *   category     `stateCategoryCollections`: the region's categories, in its order. The one made of city designs ("Seu Lugar") is not a list of
 *                collections: its panel is the region's states and, under each, a few cities (`places`).
 *   subcategory  `stateSubcategoryCollections`: every other public collection the region uses. INK has no parent/child between collections, so a
 *                subcategory goes under the category it shares the most products with (all the region's products, not one state's); one that
 *                shares none goes to "Mais coleções", so a new collection is never left out of the menu.
 *   strip        what is not a kind of print but an occasion, a public or a curation (Natal, Kids, Novidades…): a line under the panel.
 *
 * SKETCH: the strip is a fixed list of slugs (`STRIP_SLUGS`) and the label is a constant; both are meant to become CMS choices once the layout is
 * agreed. Nothing here adds a block `kind` to the navigation the INK Worker reads (`/api/navbar` is untouched).
 */
export type MegaLink = { label: string; href: string; detail?: string };
export type MegaPlace = { uf: string; label: string; href: string; detail?: string; cities: MegaLink[]; trackState?: { state: string; region: string } };
export type MegaCategory =
  | { kind: "places"; id: string; label: string; href: string; detail?: string; places: MegaPlace[] }
  /** `href` null: the group has no page of its own ("Mais coleções"), it only holds the collections that belong to no category. */
  | { kind: "collection"; id: string; label: string; href: string | null; detail?: string; subcategories: MegaLink[] };
export type MegaMenuData = { label: string; categories: MegaCategory[]; strip: MegaLink[] };

export const MEGA_LABEL = "Estampas";
/** The collections that are not a kind of print (an occasion, a public, a curation): a line under the open menu, in this order. */
export const STRIP_SLUGS: readonly string[] = ["novidades", "kids", "natal", "a-moda-daqui"];
export const OTHERS_ID = "mais-colecoes";
export const OTHERS_LABEL = "Mais coleções";
/** Cities shown under each state of "Seu Lugar" (the region's curated showcase, capitals first; the rest is one click away on the state page). */
const CITIES_PER_STATE = 6;
/** How many members of a subcategory are tested against the categories: enough to tell where it belongs, never a 50k-product internal list. */
const OVERLAP_SAMPLE = 2000;

/** A category made of city designs (not of collections): its panel is the region's states. */
const isPlaces = (c: CollectionRecord): boolean => c.cityDesignCount > c.merchCount;

const memberSets = new WeakMap<CollectionRecord, Set<string>>();
const membersOf = (c: CollectionRecord): Set<string> => {
  let set = memberSets.get(c);
  if (!set) memberSets.set(c, (set = new Set(c.allMemberIds ?? c.memberIds)));
  return set;
};

const parentMemo = new WeakMap<CollectionRecord, Map<string, number>>();
/**
 * The index (in `categories`) of the category a subcategory shares the most products with, or -1 when it shares none. Kept per (record, categories): the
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

export function megaMenu(region: RegionSlug, doc: ScopeDoc | undefined, states: readonly NavItemData[], filePath?: string): MegaMenuData | null {
  const store = storeForRegion(region);
  const records = getStoreCollections(store, filePath)?.collections;
  if (!doc || !records) return null;
  const notes = new Map((doc.collections?.descriptions ?? []).map((d) => [`${d.store}:${d.collectionId}`, d.text]));
  const link = (c: CollectionRecord): MegaLink | null => {
    const slug = collectionPageSlug(doc, store, c.id, filePath);
    const detail = notes.get(`${store}:${c.id}`);
    return slug ? { label: c.name, href: collectionPagePath(region, slug), ...(detail ? { detail } : {}) } : null;
  };

  const strip = STRIP_SLUGS.flatMap((slug) => {
    const record = records.find((c) => c.slug === slug);
    const entry = record ? link(record) : null;
    return entry ? [entry] : [];
  });
  const inStrip = new Set(STRIP_SLUGS);

  const categories = stateCategoryCollections(region, doc, filePath).records.filter((c) => !inStrip.has(c.slug) && link(c));
  const subcategories = stateSubcategoryCollections(region, doc, filePath).records.filter((c) => !inStrip.has(c.slug) && link(c));
  if (categories.length === 0) return null;

  const picks = journeyPicks(region, 40);
  const placesOf = (): MegaPlace[] =>
    states.map((s) => {
      const uf = s.trackState?.state ?? s.badge ?? s.label;
      const cities = picks.filter((p) => p.uf === uf).slice(0, CITIES_PER_STATE).map((p): MegaLink => ({ label: p.name, href: `${s.href}/${p.slug}` }));
      return { uf, label: s.label, href: s.href, ...(s.detail ? { detail: s.detail } : {}), cities, ...(s.trackState ? { trackState: s.trackState } : {}) };
    });

  const inside = new Map<number, MegaLink[]>();
  const orphans: MegaLink[] = [];
  for (const sub of subcategories) {
    const entry = link(sub)!;
    const parent = parentOf(sub, categories);
    if (parent < 0) orphans.push(entry);
    else inside.set(parent, [...(inside.get(parent) ?? []), entry]);
  }

  const out: MegaCategory[] = categories.map((c, k) => {
    const entry = link(c)!;
    if (isPlaces(c) && states.length > 0) return { kind: "places", id: c.slug, ...entry, places: placesOf() };
    return { kind: "collection", id: c.slug, ...entry, subcategories: inside.get(k) ?? [] };
  });
  if (orphans.length > 0) out.push({ kind: "collection", id: OTHERS_ID, label: OTHERS_LABEL, href: null, subcategories: orphans });
  return { label: MEGA_LABEL, categories: out, strip };
}

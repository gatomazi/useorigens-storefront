import type { CarouselItem } from "@/components/catalog/ProductCarousel";
import type { CommerceStoreKey, RegionSlug } from "../geo/regions";
import type { ArticleKind } from "../umapenca/types";
import { SUL_INK, SUL_INK_ORIGIN } from "../ink/sul-domain";
import { CUSTOMIZER_SEGMENT, PAGE_SEGMENT, type Destination, type EditorialModuleKey, type Section, type Source } from "./schema";
import { sortProducts, type ProductSort, type ProductSalesUnits } from "../catalog/product-sort";
import { pageHref } from "./pages";

/**
 * Section data sources (docs/admin/cms-v1-round2.md §3, docs/admin/cms-v1-round3.md §3). A source either yields items or says,
 * explicitly, why it cannot: an unavailable source hides its section (like an empty one does today) instead of guessing products.
 */
export type UnavailableReason =
  | "ink-collections-not-synced" // no collections snapshot (yet) — the current production state
  | "collection-not-found" // the collection is not in the snapshot of that store
  | "collection-not-enabled" // an internal (hidden-on-INK) collection the CMS has not enabled
  | "collection-needs-resync" // recorded by an older sync that kept no members: run collections:sync again
  | "collection-has-no-products" // none of its products exist in the store's catalog snapshot
  | "collection-all-hidden" // the section hides every product the collection has
  | "manual-source-not-implemented"
  | "umapenca-not-synced"; // no Uma Penca snapshot yet (npm run umapenca:sync / the cron)

export type SourceResult = { status: "ok"; items: CarouselItem[] } | { status: "unavailable"; reason: UnavailableReason };

export type EditorialItems = Readonly<Record<EditorialModuleKey, CarouselItem[]>>;

/** How a section arranges its collection: the owner's order (`productIds`, absent = INK's) and the products it leaves out. */
export type CategoryArrangement = { productIds?: readonly string[]; hiddenIds?: readonly string[] };

/**
 * The ids a section shows, in its order, from the collection's stored products (`memberIds`, INK order): the owner's order first, keeping only
 * ids still among them (a product that left the collection, or fell past its first MAX_STORED_MEMBERS, is skipped), then every other member in
 * INK's order (what INK added since); hidden ids never. Pure: the storefront and the panel's list use the same rule.
 */
export function arrangeMembers(memberIds: readonly string[], arrangement?: CategoryArrangement): string[] {
  const hidden = new Set(arrangement?.hiddenIds ?? []);
  const members = new Set(memberIds);
  const pinned = [...new Set(arrangement?.productIds ?? [])].filter((id) => members.has(id));
  const placed = new Set(pinned);
  return [...pinned, ...memberIds.filter((id) => !placed.has(id))].filter((id) => !hidden.has(id));
}

export type InkCategorySource = Extract<Source, { kind: "ink-category" }>;

/**
 * Real products of one INK collection, already limited to this store's own catalog and arranged as this region arranges the collection. Supplied by the
 * server (never fetched here), which knows the document the arrangement lives in.
 */
export type CategoryLookup = (source: InkCategorySource) => SourceResult;

/** One page of a collection's products (a paged grid): `page` is 1-based; `pageCount` ≥ 1 whenever the collection has products. */
export type CollectionPageResult = { status: "ok"; items: CarouselItem[]; total: number; page: number; pageCount: number } | { status: "unavailable"; reason: UnavailableReason };
export type CollectionPageLookup = (source: InkCategorySource, page: number) => CollectionPageResult;

/** The Uma Penca articles of these kinds, at most `limit`, as carousel items. Supplied by the server from the synced snapshot. */
export type UmaPencaLookup = (kinds: readonly ArticleKind[], limit: number, sort?: ProductSort) => SourceResult;

export function resolveSource(source: Source, editorial: EditorialItems, categories?: CategoryLookup, umapenca?: UmaPencaLookup, editorialCatalog?: EditorialItems, sales: ProductSalesUnits = null): SourceResult {
  switch (source.kind) {
    case "editorial-module": {
      const base = editorial[source.key];
      const candidates = source.sort && source.sort !== "collection" ? editorialCatalog?.[source.key] ?? base : base;
      return { status: "ok", items: sortProducts(candidates, source.sort, sales).slice(0, base.length) };
    }
    case "ink-category":
      // Only a real, synced, available collection resolves. Categories are never inferred from product names or tags.
      return categories ? categories(source) : { status: "unavailable", reason: "ink-collections-not-synced" };
    case "manual":
      return { status: "unavailable", reason: "manual-source-not-implemented" };
    case "umapenca":
      return umapenca ? umapenca(source.articleKinds, source.limit, source.sort) : { status: "unavailable", reason: "umapenca-not-synced" };
  }
}

/**
 * Public storefront URL of a collection. The pattern `https://www.<store>.com.br/<store>/collections/<slug>` was checked against the
 * live stores on 2026-09-23: the 4 editorial Sul slugs, plus `fala-de-onde` (Norte) and `lenda-do-centro` (Centro), answer 200,
 * and an unknown slug answers 404 on both. `use-origens` (the future consolidated store) has no verified pattern, so it is null.
 */
const STORE_SITE: Partial<Record<CommerceStoreKey, string>> = { "use-sul": "usesul", "use-norte": "usenorte", "use-centro": "usecentro" };
const COLLECTION_SLUG = /^[a-z0-9][a-z0-9-]{0,80}$/;

export function collectionUrl(store: CommerceStoreKey, slug: string): string | null {
  if (store === "use-sul") return COLLECTION_SLUG.test(slug) ? `${SUL_INK_ORIGIN}${SUL_INK.base}/collections/${slug}` : null; // the single store's domain (ink/sul-domain.ts)
  const site = STORE_SITE[store];
  return site && COLLECTION_SLUG.test(slug) ? `https://www.${site}.com.br/${site}/collections/${slug}` : null;
}

/**
 * How a collection becomes a link, from the server's snapshot: `inkSlug` = the slug of its PUBLIC page on INK; `pageSlug` = the slug of the storefront's own
 * collection page, when the region can show that collection (null otherwise: no page, no link).
 */
export type CollectionLinks = {
  inkSlug?: (store: CommerceStoreKey, collectionId: number) => string | null;
  pageSlug?: (store: CommerceStoreKey, collectionId: number) => string | null;
  /** The address of a personalisation model of the rendered region, when it is live (null: missing or switched off, no link). */
  customizerSlug?: (customizerId: string) => string | null;
  /** The INK product of a model that lives there (`Customizer.inkUrl`): when present, the button goes to INK instead of the model's page. */
  customizerInkUrl?: (customizerId: string) => string | null;
};

/** The storefront's own page of a collection: a parent-category landing address (a published landing with the same address takes its place). */
export const collectionPagePath = (region: RegionSlug, slug: string): string => `/${region}/${PAGE_SEGMENT.categoryLanding}/${slug}`;

/**
 * Real href of a CTA destination, or `null` when it cannot be resolved (an INK collection needs its slug from the snapshot; a page needs the
 * region it is rendered in). A link to a page is only ever built for the region being rendered: a page of another region is never linked.
 */
export function destinationHref(dest: Destination, links?: CollectionLinks, region?: RegionSlug): string | null {
  if (dest.kind === "route") return dest.path;
  if (dest.kind === "external") return dest.url;
  if (dest.kind === "anchor") return `#${dest.anchor}`;
  if (dest.kind === "page") return region ? pageHref(region, { kind: dest.pageKind, slug: dest.slug }) : null;
  if (dest.kind === "collection-page") {
    const slug = region ? links?.pageSlug?.(dest.store, dest.collectionId) : null;
    return region && slug ? collectionPagePath(region, slug) : null;
  }
  if (dest.kind === "customizer") {
    const slug = region ? links?.customizerSlug?.(dest.customizerId) : null;
    if (!region || !slug) return null;
    return links?.customizerInkUrl?.(dest.customizerId) ?? `/${region}/${CUSTOMIZER_SEGMENT}/${slug}`;
  }
  const slug = links?.inkSlug?.(dest.store, dest.collectionId);
  return slug ? collectionUrl(dest.store, slug) : null;
}

/**
 * A campaign's button is its whole point: one whose button has no link in the region (a collection without enough of the region's products, a model it
 * does not have) is left out rather than shown as a dead end. It comes back by itself once the region has them.
 */
export const campaignLeadsNowhere = (s: Section, links: CollectionLinks | undefined, region: RegionSlug): boolean =>
  s.template === "campaign" && !!s.cta && !destinationHref(s.cta.dest, links, region);

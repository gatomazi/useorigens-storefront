/**
 * Pure helpers for the pages of a region (hotpages and parent-category landings): URLs, lookup, constructors. No I/O, no `server-only`, so the
 * admin, the storefront and the tests share them.
 */
import type { RegionSlug } from "../geo/regions";
import { CUSTOMIZER_SEGMENT, DEFAULT_PAGE_PRODUCTS, PAGE_SEGMENT, RESERVED_SLUGS, type Appearance, type CollectionRef, type Customizer, type Page, type PageKind, type ScopeDoc, type Section } from "./schema";

export const PAGE_KIND_LABEL: Record<PageKind, string> = { hotpage: "Hotpage", categoryLanding: "Categoria-pai" };

/**
 * The hotpage that composes the region's personalization page (src/lib/customization/hub.ts): shown at `/<region>/personalizar`, its own `/h/`
 * address redirecting there. ("personalizar" itself is a reserved page slug.)
 */
export const HUB_PAGE_SLUG = "personalize-a-sua";
export const pageHref = (region: RegionSlug, page: Pick<Page, "kind" | "slug">): string =>
  page.kind === "hotpage" && page.slug === HUB_PAGE_SLUG ? `/${region}/${CUSTOMIZER_SEGMENT}` : `/${region}/${PAGE_SEGMENT[page.kind]}/${page.slug}`;
/**
 * Where choosing a model leads: its personalisation product at INK when the owner made one there (`inkUrl`), otherwise the storefront's own page
 * (`/<region>/personalizar/<slug>`, which also sends the visitor to INK when the model has an `inkUrl`). The ONE place that decides it.
 */
export const customizerHref = (region: RegionSlug, m: Pick<Customizer, "slug"> & Partial<Pick<Customizer, "inkUrl">>): string => m.inkUrl ?? `/${region}/${CUSTOMIZER_SEGMENT}/${m.slug}`;

export const findPage = (doc: ScopeDoc | undefined, kind: PageKind, slug: string): Page | undefined => doc?.pages?.find((p) => p.kind === kind && p.slug === slug);
/** A page the storefront may serve: present in the PUBLISHED document and not archived. */
export const livePage = (doc: ScopeDoc | undefined, kind: PageKind, slug: string): Page | undefined => {
  const p = findPage(doc, kind, slug);
  return p && !p.archived ? p : undefined;
};
export const liveCustomizer = (doc: ScopeDoc | undefined, slug: string): Customizer | undefined => doc?.customizers?.find((m) => m.slug === slug && m.active);

/** The page as a document the home renderer understands (its sections as the `home`): the SAME components draw a page and the home. */
export const pageAsHomeDoc = (doc: ScopeDoc, page: Page): ScopeDoc => ({ ...doc, home: { sections: page.sections } });

/** `Dia dos Pais!` → `dia-dos-pais` (accents removed, at most 60 characters). */
export function slugify(text: string): string {
  return text
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60)
    .replace(/-+$/g, "");
}

/** A slug nobody in `taken` uses and that is not reserved: `slug`, `slug-2`, `slug-3`… */
export function uniqueSlug(base: string, taken: ReadonlySet<string>): string {
  let root = slugify(base) || "pagina";
  if (root.length < 2) root = `${root}-x`;
  if (RESERVED_SLUGS.includes(root)) root = `${root}-pagina`;
  if (!taken.has(root)) return root;
  for (let n = 2; ; n++) {
    const candidate = `${root.slice(0, 56)}-${n}`;
    if (!taken.has(candidate)) return candidate;
  }
}

const noImage = (): Appearance => ({ fill: { kind: "none" }, focal: { mobile: { x: 50, y: 50 }, desktop: { x: 50, y: 50 } }, overlay: { preset: "none" } });

/** The first section of a page: title, subtitle, optional button and background (the same appearance controls as any section). */
export function newPageHero(id: string, title: string, subtitle?: string): Section {
  return {
    id, anchor: "topo", headingId: "topo-title", template: "page-hero", active: true, locked: true, title, ...(subtitle ? { subtitle } : {}),
    appearance: { ...noImage(), fill: { kind: "solid", color: "token:region-primary" } },
    layout: { variant: "standard", tone: "dark", surface: "region-primary" },
  };
}

export function newPage(input: { id: string; kind: PageKind; title: string; slug: string; heroId: string; subtitle?: string }): Page {
  return { id: input.id, kind: input.kind, slug: input.slug, title: input.title, seo: { indexable: false }, sections: [newPageHero(input.heroId, input.title, input.subtitle)], version: 1 };
}

/**
 * The paged grid of a collection page: every product of the collection, `DEFAULT_PAGE_PRODUCTS` per page, "% OFF" on the ones on promotion (worked
 * out from INK's own two prices), on the page's ground. Arranged like every section of that collection (`collections.arrangements`).
 */
export function newCollectionGrid(id: string, ref: CollectionRef): Section {
  return {
    id, anchor: "produtos", headingId: "produtos-title", template: "product-carousel", active: true, title: "Todos os produtos",
    layout: { variant: "standard", tone: "light", surface: "plain", display: "paged", tags: { discount: true } },
    source: { kind: "ink-category", ...ref, order: "category", limit: DEFAULT_PAGE_PRODUCTS },
    analyticsSource: "collectionPage",
    appearance: noImage(),
  };
}

/**
 * A collection page as a parent-category landing: the hero with the collection's name, then its paged grid. The storefront draws it for any collection
 * the region can use, with no document behind it (`collectionLanding`); "Personalizar página" puts the same page in the draft, for the owner to dress.
 */
export function newCollectionLanding(input: { id: string; heroId: string; gridId: string; title: string; slug: string; ref: CollectionRef }): Page {
  const page = newPage({ id: input.id, kind: "categoryLanding", title: input.title, slug: input.slug, heroId: input.heroId });
  return { ...page, sections: [...page.sections, newCollectionGrid(input.gridId, input.ref)] };
}

/**
 * Whether a published collection landing still opens like the automatic one ("Personalizar página" and published without dressing the hero): a hero
 * with only the title — no subtitle, no button, no published picture (`hasPicture`) — and the paged grid of a collection. It then gets the same short
 * header, so the products come first; a hero the owner dressed keeps its full size.
 */
export function plainCollectionLanding(page: Page, hasPicture: (appearance: Appearance) => boolean): boolean {
  const active = page.sections.filter((s) => s.active);
  const hero = active.find((s) => s.template === "page-hero");
  if (!hero || hero.subtitle?.trim() || hero.cta || hasPicture(hero.appearance)) return false;
  return active.some((s) => s.layout?.display === "paged" && s.source?.kind === "ink-category");
}

/** The collection a landing is the page of: its paged grid's (or, failing that, its first product section's) INK collection. */
export function landingCollection(page: Page): { store: string; collectionId: number } | null {
  const grid = page.sections.find((s) => s.layout?.display === "paged" && s.source?.kind === "ink-category") ?? page.sections.find((s) => s.source?.kind === "ink-category");
  return grid?.source?.kind === "ink-category" ? { store: grid.source.store, collectionId: grid.source.collectionId } : null;
}

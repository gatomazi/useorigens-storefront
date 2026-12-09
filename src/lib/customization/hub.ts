import type { RegionSlug } from "../geo/regions";
import { customizerHref, HUB_PAGE_SLUG } from "../site-config/pages";
import { isUmaPencaSource, type Customizer, type MediaRef, type PublishedBundle, type ScopeDoc } from "../site-config/schema";
import type { CreateYourOwnCard } from "../umapenca/customizer-cards";
import { inkSlugOf, type InkCardInfo, type InkSource } from "./ink-product";
import { shownPrice } from "./price";
import { brl } from "./promo";

/** The region's page with every personalized print: `/<region>/personalizar`. */
export const personalizationHubHref = (region: RegionSlug): string => `/${region}/personalizar`;

/**
 * The CMS page (a hotpage, `HUB_PAGE_SLUG`) that composes that address when the owner builds it ("Montar a página" in Personalização): its sections
 * — the live banner, the models' cards, anything else a page takes — are shown at `/<region>/personalizar`. Without it, the plain list of models.
 */
export { HUB_PAGE_SLUG };

/** `ref`/`info`: the model's own picture (CMS media); absent for a model that lives at INK and takes INK's picture (`inkImage`). */
/** INK's storefront photo of a product: 800 × 820. */
const INK_PHOTO = { width: 800, height: 820 } as const;

export type ListableModel = { model: Customizer; ref?: MediaRef; info?: PublishedBundle["media"][string]; inkImage?: string };

/**
 * The shirt models of the personalization page: the region's PUBLISHED, active ones, with the art editor (the surname, the plate…) or as a plain
 * request (a neighbourhood, a legend), in the CMS order. Pure; the page, its cards and the site search all read this list, so they never disagree.
 * Same rules as the "Crie a sua" cards (src/lib/umapenca/customizer-cards.ts): a model without a mockup, whose image is not in the bundle, or of
 * another region is left out — never a broken card. Uma Penca models (canecas, ecobags) are not here.
 */
export function listablePersonalizationModels(doc: ScopeDoc | undefined, media: PublishedBundle["media"], region: RegionSlug, ink?: (inkUrl: string) => InkCardInfo | null): ListableModel[] {
  if (!doc || doc.scope !== region) return [];
  return (doc.customizers ?? []).flatMap((model): ListableModel[] => {
    if (!model.active || isUmaPencaSource(model.source)) return [];
    const ref = model.cardImage ?? model.pageMockup;
    if (ref) {
      const info = media[ref.assetId];
      if (info) return [{ model, ref, info }];
    }
    // A model that lives at INK needs no picture of its own: it takes the product's, once INK has answered (never a broken card before that).
    const inkImage = model.inkUrl ? ink?.(model.inkUrl)?.imageUrl : undefined;
    return inkImage ? [{ model, inkImage }] : [];
  });
}

/** What the card's button says: a model with the art editor is personalized on the spot; one without it is a request the team answers. */
export const personalizationCta = (model: Pick<Customizer, "studioArts"> & Partial<Pick<Customizer, "inkUrl">>): "Personalizar" | "Solicitar" => (model.studioArts?.length || model.inkUrl ? "Personalizar" : "Solicitar");

/**
 * The cards of the personalization page, with the model's price like a product's card (the owner's rule of 02/12/2026: R$ 129,90 on every
 * personalization). A model without a price has none on its card. Never a promise of buying on the spot: the button only invites to personalize or to ask.
 * `ink` (server callers: `inkCatalog`) is what INK says: the price and the picture of a model that lives there, and the published products of INK's
 * category of the personalisation products. Those products are listed ON THEIR OWN, first, with INK's name, picture and price; a model that names one
 * of them (`inkUrl`) takes the product's place instead — active, it sets the title, the order and the words; switched off, it hides the product.
 */
export function personalizationCards(doc: ScopeDoc | undefined, media: PublishedBundle["media"], region: RegionSlug, now: Date = new Date(), ink?: InkSource): CreateYourOwnCard[] {
  const fromModels = listablePersonalizationModels(doc, media, region, ink?.card).map(({ model, ref, info, inkImage }): CreateYourOwnCard => {
    // A model that lives at INK shows INK's own price and promotion, like a product's card; until INK has answered, the model's own price stands in.
    const shown = (model.inkUrl ? ink?.card(model.inkUrl)?.price : null) ?? shownPrice(model, now);
    return {
      id: model.id,
      href: customizerHref(region, model),
      title: model.name,
      ...(model.description ? { description: model.description } : {}),
      cta: personalizationCta(model),
      ...(shown ? { price: brl(shown.promotionalPrice ?? shown.price), ...(shown.promotionalPrice ? { fullPrice: brl(shown.price) } : {}) } : {}),
      image: info && ref
        ? { src: info.src, width: info.width, height: info.height, ...(info.variants ? { variants: info.variants } : {}), alt: ref.decorative ? "" : ref.alt || model.name }
        : { src: inkImage!, width: INK_PHOTO.width, height: INK_PHOTO.height, alt: model.name },
    };
  });
  if (!doc || doc.scope !== region || !ink?.listed.length) return fromModels;
  // A model of the region that names a product — on or off — has the say about it.
  const named = new Set((doc.customizers ?? []).flatMap((m) => (m.inkUrl ? [inkSlugOf(m.inkUrl)] : [])));
  const own = ink.listed.filter((x) => x.imageUrl && !named.has(x.slug)).map((x): CreateYourOwnCard => ({
    id: `ink:${x.slug}`,
    href: x.url,
    title: x.name,
    cta: "Personalizar",
    price: brl(x.promotionalPrice ?? x.price),
    ...(x.promotionalPrice ? { fullPrice: brl(x.price) } : {}),
    image: { src: x.imageUrl!, width: INK_PHOTO.width, height: INK_PHOTO.height, alt: x.name },
  }));
  return [...own, ...fromModels];
}

/**
 * The address the menu's "Personalize" link leads to, for a PUBLISHED region document: present only while the page has a card to show, so the menu
 * never leads to an empty page (that page answers 404 without cards).
 */
export function personalizeLinkOf(doc: ScopeDoc | undefined, media: PublishedBundle["media"], region: RegionSlug): { personalizeHref: string } | Record<string, never> {
  return listablePersonalizationModels(doc, media, region).length > 0 ? { personalizeHref: personalizationHubHref(region) } : {};
}

/**
 * The same for a DRAFT (the panel's menu preview): a model's image may not be published yet, so only the models count. The storefront decides again
 * with the published images (`personalizeLinkOf`).
 */
export function draftPersonalizeLinkOf(doc: ScopeDoc | undefined, region: RegionSlug): { personalizeHref: string } | Record<string, never> {
  const any = doc?.scope === region && (doc.customizers ?? []).some((m) => m.active && m.pageMockup && !isUmaPencaSource(m.source));
  return any ? { personalizeHref: personalizationHubHref(region) } : {};
}

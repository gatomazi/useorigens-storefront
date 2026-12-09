import type { RegionSlug } from "../geo/regions";
import { customizerHref, HUB_PAGE_SLUG } from "../site-config/pages";
import { isUmaPencaSource, type Customizer, type MediaRef, type PublishedBundle, type ScopeDoc } from "../site-config/schema";
import type { CreateYourOwnCard } from "../umapenca/customizer-cards";
import { shownPrice, type ShownPrice } from "./price";
import { brl } from "./promo";

/** The region's page with every personalized print: `/<region>/personalizar`. */
export const personalizationHubHref = (region: RegionSlug): string => `/${region}/personalizar`;

/**
 * The CMS page (a hotpage, `HUB_PAGE_SLUG`) that composes that address when the owner builds it ("Montar a página" in Personalização): its sections
 * — the live banner, the models' cards, anything else a page takes — are shown at `/<region>/personalizar`. Without it, the plain list of models.
 */
export { HUB_PAGE_SLUG };

export type ListableModel = { model: Customizer; ref: MediaRef; info: PublishedBundle["media"][string] };

/**
 * The shirt models of the personalization page: the region's PUBLISHED, active ones, with the art editor (the surname, the plate…) or as a plain
 * request (a neighbourhood, a legend), in the CMS order. Pure; the page, its cards and the site search all read this list, so they never disagree.
 * Same rules as the "Crie a sua" cards (src/lib/umapenca/customizer-cards.ts): a model without a mockup, whose image is not in the bundle, or of
 * another region is left out — never a broken card. Uma Penca models (canecas, ecobags) are not here.
 */
export function listablePersonalizationModels(doc: ScopeDoc | undefined, media: PublishedBundle["media"], region: RegionSlug): ListableModel[] {
  if (!doc || doc.scope !== region) return [];
  return (doc.customizers ?? []).flatMap((model) => {
    if (!model.active || !model.pageMockup || isUmaPencaSource(model.source)) return [];
    const ref = model.cardImage ?? model.pageMockup;
    const info = media[ref.assetId];
    return info ? [{ model, ref, info }] : [];
  });
}

/** What the card's button says: a model with the art editor is personalized on the spot; one without it is a request the team answers. */
export const personalizationCta = (model: Pick<Customizer, "studioArts"> & Partial<Pick<Customizer, "inkUrl">>): "Personalizar" | "Solicitar" => (model.studioArts?.length || model.inkUrl ? "Personalizar" : "Solicitar");

/**
 * The cards of the personalization page, with the model's price like a product's card (the owner's rule of 02/12/2026: R$ 129,90 on every
 * personalization). A model without a price has none on its card. Never a promise of buying on the spot: the button only invites to personalize or to ask.
 * `inkPrice` (server callers: `inkPriceLookup`) gives the price INK charges for a model that lives there.
 */
export function personalizationCards(doc: ScopeDoc | undefined, media: PublishedBundle["media"], region: RegionSlug, now: Date = new Date(), inkPrice?: (inkUrl: string) => ShownPrice | null): CreateYourOwnCard[] {
  return listablePersonalizationModels(doc, media, region).map(({ model, ref, info }) => {
    // A model that lives at INK shows INK's own price and promotion, like a product's card; until INK has answered, the model's own price stands in.
    const shown = (model.inkUrl ? inkPrice?.(model.inkUrl) : null) ?? shownPrice(model, now);
    return {
      id: model.id,
      href: customizerHref(region, model),
      title: model.name,
      ...(model.description ? { description: model.description } : {}),
      cta: personalizationCta(model),
      ...(shown ? { price: brl(shown.promotionalPrice ?? shown.price), ...(shown.promotionalPrice ? { fullPrice: brl(shown.price) } : {}) } : {}),
      image: { src: info.src, width: info.width, height: info.height, ...(info.variants ? { variants: info.variants } : {}), alt: ref.decorative ? "" : ref.alt || model.name },
    };
  });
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

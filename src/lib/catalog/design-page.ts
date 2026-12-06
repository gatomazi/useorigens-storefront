import { SOURCES } from "../analytics/sources";
import type { GoToInkParams } from "../analytics/track";
import { purchaseUrl } from "./commerce";
import type { CityDesignBinding } from "./types";

/**
 * The switch of the design's own page on the storefront (`/<região>/<uf>/<cidade>/<família>`, e.g. `/sul/pr/pinhao/ponto-de-origem`): the
 * "internal PDP" with its version picker and the guided help. CLOSED unless `DESIGN_PAGE=on` is set: picking a design always ends on its INK
 * product page (the store's checkout), and the page itself answers a 307 to it.
 *
 * Why closed: INK is the checkout, and the internal page is a second product page in the way (its "Escolher tamanho na loja" was one more
 * click before the real one). It is KEPT, not removed: when INK offers a headless checkout the page becomes the place where the purchase
 * happens, and turning it back on is this one variable plus a deploy (the page is ISR: the cached redirect can last up to an hour). With it on,
 * everything below goes back to what it was: the page renders, the sitemap lists it, the hero cards link to it.
 *
 * What the switch decides, in one place each:
 *   - the page itself (`[family]/page.tsx`): a 307 to INK when closed (ISR-cached; a product with no verified INK URL — a simulated preview item —
 *     has nowhere to go, so the page still renders for it);
 *   - the sitemap (`sitemap.ts`): a redirecting URL is not listed;
 *   - the links the storefront builds to the page from the home's hero (`designLink`): straight to INK, reported as GoToInk.
 * The city cards, the search and the "Sua cidade" journey never link to the page (they go to INK already, `family-card.ts`).
 * Read on the server only — the client never decides whether the page exists.
 */
export function designPageEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return (env.DESIGN_PAGE ?? "off").trim().toLowerCase() === "on";
}

export type DesignLink = { href: string; /** Set when `href` is the INK product itself: the click is reported as GoToInk. */ track?: GoToInkParams };

/**
 * Where a link to a design leads from a card that has no INK-direct tracking of its own (the home's hero): the INK product when the page is
 * closed and the product's INK URL is verified (with the click's GoToInk params), the page otherwise.
 */
export function designLink(
  binding: Pick<CityDesignBinding, "storeProductUrl" | "inkProductId" | "price"> & { simulated?: true },
  place: { pagePath: string; familyId: string; familyName: string; cityName: string; uf: string },
  env: Record<string, string | undefined> = process.env,
): DesignLink {
  const ink = designPageEnabled(env) ? null : purchaseUrl(binding);
  if (!ink) return { href: place.pagePath };
  return {
    href: ink,
    track: {
      productId: binding.inkProductId,
      sourceSection: SOURCES.heroProduct,
      city: place.cityName || undefined,
      state: place.uf || undefined,
      family: place.familyId,
      value: binding.price ?? undefined,
      productName: place.familyName,
      destinationUrl: ink,
    },
  };
}

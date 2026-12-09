import type { ShownPrice } from "./price";

/**
 * The pure side of a product that lives at INK (no `server-only`: the cards and the hub read these types and `inkSlugOf`; the file and the API
 * calls are in ink-personalizables.ts).
 */

/** `https://loja.useorigens.com.br/useorigens/product/<slug>` → `<slug>`. */
export const inkSlugOf = (inkUrl: string): string | null => /\/product\/([a-z0-9-]{1,120})$/.exec(inkUrl)?.[1] ?? null;

/** What INK tells the site about a product that lives there: its price (and promotion) and its picture. */
export type InkCardInfo = { price: ShownPrice; imageUrl?: string };

/** A published product of the INK category of the personalisation products ("Personalizáveis"), as the personalisation page lists it. */
export type InkListed = { slug: string; id: string; name: string; url: string; price: string; promotionalPrice: string | null; imageUrl?: string };

/** What the personalisation page reads: the card data of a model that names its INK product, and every published product of the INK category. */
export type InkSource = { card: (inkUrl: string) => InkCardInfo | null; listed: readonly InkListed[] };

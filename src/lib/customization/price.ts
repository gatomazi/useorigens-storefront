import type { Customizer } from "../site-config/schema";
import { directPrices } from "./promo";

/** What a model's page shows before the customer asks or creates: the normal price and, inside its window, the promotional one. */
export type ShownPrice = { price: string; promotionalPrice: string | null };

/**
 * The price a model's page shows. With direct purchase working (`direct`) it is the price INK will receive, promotion included, so the page never
 * shows a value other than the one charged; otherwise it is the model's own `price`. null = no price on the page.
 */
export function shownPrice(model: Pick<Customizer, "price" | "directPurchase">, direct: boolean, now: Date): ShownPrice | null {
  if (direct && model.directPurchase) return directPrices(model.directPurchase, "camiseta", now);
  return model.price ? { price: model.price, promotionalPrice: null } : null;
}

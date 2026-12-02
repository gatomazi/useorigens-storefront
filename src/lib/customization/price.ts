import type { Customizer } from "../site-config/schema";
import { directPrices } from "./promo";
import { effectiveDirectPurchase } from "./request-only";

/** What a model shows before the customer asks or creates: the normal price and, inside its window, the promotional one. */
export type ShownPrice = { price: string; promotionalPrice: string | null };

/**
 * The price of a model, on its page and on its card. With direct purchase working (on for the model and the request-only switch off) it is the
 * price INK will receive, promotion included, so the site never shows a value other than the one charged; otherwise it is the model's own `price`.
 * null = no price.
 */
export function shownPrice(model: Pick<Customizer, "price" | "directPurchase">, now: Date, env: Record<string, string | undefined> = process.env): ShownPrice | null {
  const direct = effectiveDirectPurchase(model, env);
  if (direct) return directPrices(direct, "camiseta", now);
  return model.price ? { price: model.price, promotionalPrice: null } : null;
}

import { brl } from "@/lib/customization/promo";
import type { ShownPrice } from "@/lib/customization/price";

/** The price line above the send button of a model's page: "Camiseta personalizada R$ 129,90", with the old price struck out inside a promotion. */
export function ModelPrice({ product, shown }: { product: string; shown: ShownPrice }) {
  return (
    <p className="t-body mb-3 font-semibold" data-testid="customization-price">
      {product} personalizada{" "}
      {shown.promotionalPrice ? (
        <>
          <s className="font-normal text-ink-mute">{brl(shown.price)}</s> <strong>{brl(shown.promotionalPrice)}</strong>
        </>
      ) : (
        <strong>{brl(shown.price)}</strong>
      )}
    </p>
  );
}

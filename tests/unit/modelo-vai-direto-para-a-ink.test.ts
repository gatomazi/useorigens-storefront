import { describe, expect, test } from "vitest";
import { familyCardModel } from "@/lib/catalog/family-card";
import { familyById } from "@/lib/catalog/families";
import { isPieceOf, type CityFamilyEntry } from "@/lib/catalog/repository";
import type { CityDesignBinding } from "@/lib/catalog/types";

// Pinhão (PR): the classic tee and its 9 garment pieces are listed by the sync as products of ONE `product_cluster_id`; a regional version of
// the design is a product of its own (its own cluster). Only the second kind is a "version".
const binding = (id: string, over: Partial<CityDesignBinding> = {}): CityDesignBinding => ({
  cityId: "4119301", designFamily: "ponto-de-origem", designVariant: "base", isPrimary: false, priority: 0, productClusterId: "380656", commerceStoreKey: "use-sul",
  inkProductId: id, slug: `pinhao-origem-pr-${id}`, storeProductUrl: `https://www.usesul.com.br/usesul/product/pinhao-origem-pr-${id}`,
  imageUrl: `https://gcp-images.majestic.ink.rsvcloud.com/images/product_v2/main_image/${id}.jpg`, price: 99.9, syncedAt: "2026-12-05T00:00:00.000Z", ...over,
});
const primary = binding("3890265", { isPrimary: true });
const entry = (variants: CityDesignBinding[], over: Partial<CityDesignBinding> = {}): CityFamilyEntry => ({ family: familyById("ponto-de-origem")!, primary: { ...primary, ...over }, variants });

describe("a garment piece of the same product is never a version of the design", () => {
  test("given the same store and cluster, when compared with the primary, then it is a piece; another cluster, another store or no cluster on the primary is not", () => {
    expect(isPieceOf(primary, binding("3890447"))).toBe(true);
    expect(isPieceOf(primary, binding("5", { designVariant: "regional", productClusterId: "999" }))).toBe(false);
    expect(isPieceOf(primary, binding("6", { commerceStoreKey: "use-norte" }))).toBe(false);
    expect(isPieceOf({ ...primary, productClusterId: undefined }, binding("7", { productClusterId: undefined }))).toBe(false);
  });
});

describe("choosing a model always ends in INK", () => {
  const opts = { href: "/sul/pr/pinhao/ponto-de-origem", cityName: "Pinhão", stateUf: "PR", directToInk: true };

  test("given a style with real versions, when its card is built, then it still opens the primary's INK product (no internal page, no 'Mais N versões')", () => {
    const card = familyCardModel(entry([binding("5", { designVariant: "regional", productClusterId: "999" })]), opts);
    expect(card.direct).toBe(true);
    expect(card.href).toBe(primary.storeProductUrl);
    expect(card.variantsCount).toBe(0);
    expect(card.track).toMatchObject({ productId: "3890265", destinationUrl: primary.storeProductUrl });
    expect(card.share?.label).not.toBe("Compartilhar estampa");
  });

  test("given a style whose INK URL cannot be verified, when its card is built, then the internal page is the fallback, never a broken link", () => {
    const card = familyCardModel(entry([], { storeProductUrl: "http://evil.example/x" }), opts);
    expect(card.direct).toBe(false);
    expect(card.href).toBe(opts.href);
  });

  test("given a card that is not asked to go straight to INK, when built, then it keeps the internal link (the family page itself, fallback only)", () => {
    expect(familyCardModel(entry([]), { ...opts, directToInk: false }).href).toBe(opts.href);
  });
});

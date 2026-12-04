import { describe, expect, test } from "vitest";
import { pickBestSellers, NOT_SUGGESTED_COLLECTIONS } from "@/lib/search/suggestions";
import type { MerchProduct } from "@/lib/catalog/types";

// Merchandise = the arts and the writing (a city's own designs are not merchandise). Cluster = the pieces of one design.
const merch = (id: string, name: string, over: Partial<MerchProduct> = {}): MerchProduct => ({
  inkProductId: id, commerceStoreKey: "use-sul", regionSlug: "sul", name, slug: `p-${id}`, storeProductUrl: `https://www.usesul.com.br/usesul/product/p-${id}`,
  imageUrl: `https://gcp-images.majestic.ink.rsvcloud.com/images/product_v2/${id}.jpg`, price: 109.9, totalSalesCount: 0, syncedAt: "t", ...over,
});
const titles = (list: ReturnType<typeof pickBestSellers>) => list.map((p) => p.title);

describe("search suggestions: the best-selling arts", () => {
  const products = [
    merch("1", "Made In Sul", { totalSalesCount: 40 }),
    merch("2", "All You Need Is Chimarrão", { totalSalesCount: 10 }),
    merch("3", "RS | Minimal", { totalSalesCount: 25 }),
    merch("4", "Dark Side of the Pampa", { totalSalesCount: 5 }),
    merch("5", "Nunca vendeu", { totalSalesCount: 0 }),
  ];

  test("given what sold in the last 30 days, then it ranks first, and the cumulative count breaks the ties and ranks the rest", () => {
    const out = pickBestSellers(products, { units: { "2": 8, "4": 8, "3": 1 }, excluded: new Set() });
    expect(titles(out)).toEqual(["All You Need Is Chimarrão", "Dark Side of the Pampa", "RS | Minimal", "Made In Sul"]);
    // A design nobody ever bought is not "most sold".
    expect(titles(out)).not.toContain("Nunca vendeu");
  });

  test("given no 30-day counts at all, then the cumulative count ranks", () => {
    expect(titles(pickBestSellers(products, { units: null, excluded: new Set() }))).toEqual(["Made In Sul", "RS | Minimal", "All You Need Is Chimarrão", "Dark Side of the Pampa"]);
  });

  test("given excluded products (a city's, custom-made, partners'), then a design with ANY piece in them is out, and the limit cuts the list", () => {
    const pieces = [merch("10", "Pocket", { productClusterId: "c1", totalSalesCount: 50 }), merch("11", "Pocket Oversized", { productClusterId: "c1", totalSalesCount: 50 })];
    const out = pickBestSellers([...products, ...pieces], { units: null, excluded: new Set(["11", "3"]) });
    expect(titles(out)).toEqual(["Made In Sul", "All You Need Is Chimarrão", "Dark Side of the Pampa"]);
    expect(pickBestSellers(products, { units: null, excluded: new Set(), limit: 2 }).length).toBe(2);
    expect(NOT_SUGGESTED_COLLECTIONS).toEqual(["personalizados", "parceiros"]);
  });

  test("given the pieces of one design, then it is ONE suggestion: the shortest name, the pieces' sales added up, the lowest price, the INK page", () => {
    const pieces = [merch("20", "Vida no Sul Oversized", { productClusterId: "c9", totalSalesCount: 3, price: 139.9 }), merch("21", "Vida no Sul", { productClusterId: "c9", totalSalesCount: 4, price: 109.9 })];
    const out = pickBestSellers(pieces, { units: { "20": 2, "21": 1 }, excluded: new Set() });
    expect(out).toEqual([{ id: "21", title: "Vida no Sul", href: "https://www.usesul.com.br/usesul/product/p-21", image: "https://gcp-images.majestic.ink.rsvcloud.com/images/product_v2/21.jpg", price: 109.9 }]);
  });

  test("given a product with no verified INK page or no picture, then it is never suggested", () => {
    const bad = [merch("30", "Sem página", { storeProductUrl: "https://evil.example/x", totalSalesCount: 99 }), merch("31", "Sem foto", { imageUrl: "", totalSalesCount: 99 }), merch("32", "Boa", { totalSalesCount: 1 })];
    expect(titles(pickBestSellers(bad, { units: null, excluded: new Set() }))).toEqual(["Boa"]);
  });
});

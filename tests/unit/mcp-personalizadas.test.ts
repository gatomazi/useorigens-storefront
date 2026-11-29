import { describe, expect, test } from "vitest";
import { buildStoreIndex } from "@/lib/catalog/indexer";
import type { CatalogSnapshot } from "@/lib/catalog/types";
import { cityBySlug } from "@/lib/geo/cities";
import { buildProductIndex, searchProducts } from "@/lib/mcp/catalog-index";
import { buildCatalogContext, classifyProduct } from "@/lib/mcp/classify";
import { product } from "./fixtures";

// The connector (and the chat that uses it) reads the same catalog snapshot as the storefront: a custom art that the indexer now binds to its
// municipality through a tag must be found by the city, as a place inside it, and counted for the city in sales questions.
const SYNC = "2026-11-27T06:00:00.000Z";
const GENERIC = "Camiseta Regional com Identidade";
const novaEsperancaDoSul = cityBySlug("RS", "nova-esperanca-do-sul")!;

const custom = product("New Hope | Origem Personalizado RS", { id: "4249742", tags: [GENERIC, "Nova Esperança do Sul"] });
const withoutTag = product("Votouro | Origem Localidade RS", { id: "4746013", tags: [GENERIC] });
const classic = product("Nova Esperança do Sul | Origem RS", { id: "4300000" });
const sul = buildStoreIndex("use-sul", [custom, withoutTag, classic], SYNC);
const snapshot: CatalogSnapshot = { version: 1, stores: { "use-sul": sul } };
const index = buildProductIndex(snapshot, null);
const ctx = buildCatalogContext(snapshot, null);

describe("custom arts bound to a municipality by tag, seen through the connector", () => {
  test("given the municipality tag, when searched by the city, then the custom art comes with the city's own art", () => {
    const found = searchProducts(index, { city: "Nova Esperança do Sul", kind: "city_design" });
    expect(found.map((e) => e.productId).sort()).toEqual(["4249742", "4300000"]);
    expect(found.find((e) => e.productId === "4249742")).toMatchObject({ uf: "RS", designVariant: "personalizado", localityName: "Nova Esperança do Sul" });
  });

  test("given the municipality tag, when searched by the city id, the UF or the original name, then it is found", () => {
    expect(searchProducts(index, { locality_id: novaEsperancaDoSul.id }).map((e) => e.productId)).toContain("4249742");
    expect(searchProducts(index, { uf: "RS", family: "ponto-de-origem" }).map((e) => e.productId)).toContain("4249742");
    expect(searchProducts(index, { text: "new hope" }).map((e) => e.productId)).toEqual(["4249742"]);
    expect(searchProducts(index, { text: "nova esperanca do sul" }).map((e) => e.productId)).toContain("4249742");
  });

  test("given no municipality tag, when searched, then the art is still left out and listed as unclassified", () => {
    expect(searchProducts(index, { text: "votouro" })).toEqual([]);
    expect(sul.excluded.map((e) => [e.inkProductId, e.reason])).toEqual([["4746013", "city-not-found"]]);
  });

  test("given the art is in the catalog, when a sale of it is classified, then it counts for the city", () => {
    expect(classifyProduct("use-sul", { id: "4249742", name: custom.name, tags: [] }, ctx)).toMatchObject({
      status: "classified",
      via: "catalog",
      uf: "RS",
      localityKey: novaEsperancaDoSul.id,
      localityName: "Nova Esperança do Sul",
    });
  });

  test("given the art is not in the snapshot yet, when a sale carries its tags, then it still counts for the city by name", () => {
    const empty = buildCatalogContext({ version: 1, stores: {} }, null);
    expect(classifyProduct("use-sul", { id: "4249742", name: custom.name, tags: custom.tags }, empty)).toMatchObject({
      status: "classified",
      via: "name",
      localityKey: novaEsperancaDoSul.id,
    });
  });
});

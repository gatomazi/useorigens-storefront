import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { collectionPageLookup } from "@/lib/catalog/collection-source";
import type { CollectionRecord } from "@/lib/catalog/collections";
import type { StoreProducts } from "@/lib/catalog/repository";
import type { MerchProduct } from "@/lib/catalog/types";
import type { InkCategorySource } from "@/lib/site-config/sources";

const ids = Array.from({ length: 60 }, (_, i) => String(100 + i));
const merch = (id: string, price: number): MerchProduct => ({ inkProductId: id, commerceStoreKey: "use-sul", regionSlug: "sul", name: `Produto ${id}`, slug: `p-${id}`, storeProductUrl: `https://www.usesul.com.br/usesul/product/${id}`, imageUrl: "https://gcp-images.majestic.ink.rsvcloud.com/images/product_v2/x.jpg", price, totalSalesCount: 0, syncedAt: "t" });
/** A catalog snapshot as the repository holds it: ONE object until the catalog is rebuilt (the existing tests build a new one per call, which never reuses a list). */
const catalog = (): StoreProducts => ({ merch: new Map(ids.map((id, i) => [id, merch(id, 200 - i)])), cityDesigns: new Map() });
const source = (over: Partial<InkCategorySource> = {}): InkCategorySource => ({ kind: "ink-category", store: "use-sul", collectionId: 10, order: "category", limit: 24, ...over });
const record = (id: number): CollectionRecord => ({ id, name: `c${id}`, slug: `c-${id}`, position: id, isAvailable: true, reportedProductCount: 60, matchedCount: 60, merchCount: 60, cityDesignCount: 0, memberIds: ids.slice(0, 48), allMemberIds: ids });

describe("the cards of a collection are built once while nothing they came from has changed", () => {
  let dir: string;
  let filePath: string;
  const env = process.env;
  const write = (collections: CollectionRecord[]) => writeFile(filePath, JSON.stringify({ version: 2, stores: { "use-sul": { commerceStoreKey: "use-sul", syncedAt: "t", catalogSyncedAt: "c", totalCount: collections.length, collections } } }));
  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "collection-cards-"));
    filePath = path.join(dir, "collections-snapshot.json"); // the default place, as in production: the synced collections are then ONE cached snapshot with records that keep their identity
    await write([record(10), record(11)]);
    process.env = { ...env, CATALOG_SNAPSHOT_DIR: dir };
  });
  afterEach(async () => {
    process.env = env;
    await rm(dir, { recursive: true, force: true });
  });
  const firstCard = (r: ReturnType<ReturnType<typeof collectionPageLookup>>) => (r.status === "ok" ? r.items[0] : undefined);

  test("given the same catalog, when two pages are asked, then they are slices of one list of cards (the same objects, not rebuilt)", () => {
    const products = catalog();
    const lookup = collectionPageLookup(() => products, () => new Set(), undefined);
    const a = lookup(source(), 1);
    const b = lookup(source(), 1);
    const c = lookup(source(), 2);
    expect(a).toMatchObject({ status: "ok", total: 60, pageCount: 3 });
    expect(firstCard(b)).toBe(firstCard(a));
    expect(c.status === "ok" && c.items.map((i) => i.id)).toEqual(ids.slice(24, 48));
    // Another lookup (the next request) reuses it too.
    expect(firstCard(collectionPageLookup(() => products, () => new Set(), undefined)(source(), 1))).toBe(firstCard(a));
  });

  test("given the catalog is rebuilt, when asked again, then the cards are built again from the new one", () => {
    const before = firstCard(collectionPageLookup(() => catalog(), () => new Set(), undefined)(source(), 1));
    const rebuilt: StoreProducts = { ...catalog(), merch: new Map([...catalog().merch, ["100", merch("100", 1)]]) };
    const after = firstCard(collectionPageLookup(() => rebuilt, () => new Set(), undefined)(source(), 1));
    expect(after).not.toBe(before);
    expect(after?.price).not.toBe(before?.price);
  });

  test("given another order, another collection or another region's lookup, when asked, then each has its own list and the order is right", () => {
    const products = catalog();
    const lookup = collectionPageLookup(() => products, () => new Set(), undefined);
    const byCollection = lookup(source(), 1);
    const cheapest = lookup(source({ sort: "price-asc" }), 1);
    const dearest = lookup(source({ sort: "price-desc" }), 1);
    expect(byCollection.status === "ok" && byCollection.items[0]?.id).toBe("100");
    expect(cheapest.status === "ok" && cheapest.items[0]?.id).toBe("159"); // price 200 - 59
    expect(dearest.status === "ok" && dearest.items[0]?.id).toBe("100");
    // Asked again: still right, and the first one is not turned into the last by the sorts that came after it.
    const again = lookup(source(), 1);
    expect(again.status === "ok" && again.items[0]?.id).toBe("100");
    const other = lookup(source({ collectionId: 11 }), 1);
    expect(other).toMatchObject({ status: "ok", total: 60 });
    expect(firstCard(other)).not.toBe(firstCard(byCollection)); // collection 11's own list
    expect(lookup(source({ collectionId: 999 }), 1)).toMatchObject({ status: "unavailable", reason: "collection-not-found" });
  });

  test("given the collection's arrangement changes, when asked again, then the new arrangement shows at once", () => {
    const products = catalog();
    let arrangement: { productIds?: string[]; hiddenIds?: string[] } | undefined;
    const lookup = collectionPageLookup(() => products, () => new Set(), undefined, () => arrangement);
    expect(lookup(source(), 1)).toMatchObject({ total: 60 });
    arrangement = { productIds: ["159"], hiddenIds: ["100"] };
    const arranged = lookup(source(), 1);
    expect(arranged).toMatchObject({ total: 59 });
    expect(arranged.status === "ok" && arranged.items.slice(0, 2).map((i) => i.id)).toEqual(["159", "101"]);
    arrangement = undefined;
    expect(lookup(source(), 1)).toMatchObject({ total: 60 });
  });

  test("given the synced collections change on disk, when asked again, then the new members show (a new record, not the kept list)", async () => {
    const products = catalog();
    const lookup = collectionPageLookup(() => products, () => new Set(), undefined);
    expect(lookup(source(), 1)).toMatchObject({ total: 60 });
    await write([{ ...record(10), allMemberIds: ids.slice(0, 30), memberIds: ids.slice(0, 30) }, record(11)]);
    const later = new Date(Date.now() + 5000);
    await import("node:fs/promises").then((fs) => fs.utimes(filePath, later, later));
    expect(lookup(source(), 1)).toMatchObject({ total: 30 });
  });

  test("given 'Mais vendidas', when the sales numbers are other ones, then the list is sorted again (and the same numbers reuse it)", () => {
    const products = catalog();
    const salesA = { "105": 50, "106": 10 };
    const salesB = { "106": 90 };
    const first = collectionPageLookup(() => products, () => new Set(), undefined, undefined, undefined, salesA)(source({ sort: "best-selling" }), 1);
    const sameNumbers = collectionPageLookup(() => products, () => new Set(), undefined, undefined, undefined, salesA)(source({ sort: "best-selling" }), 1);
    const other = collectionPageLookup(() => products, () => new Set(), undefined, undefined, undefined, salesB)(source({ sort: "best-selling" }), 1);
    expect(first.status === "ok" && first.items.slice(0, 2).map((i) => i.id)).toEqual(["105", "106"]);
    expect(firstCard(sameNumbers)).toBe(firstCard(first));
    expect(other.status === "ok" && other.items[0]?.id).toBe("106");
  });
});

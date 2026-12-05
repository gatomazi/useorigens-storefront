import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { applyOp } from "@/lib/admin/draft-ops";
import { diffDocs } from "@/lib/admin/diff";
import { isNavigationOnly, megaMenu, MEGA_LABEL, OTHERS_ID, productsMenuOverview, withArticles } from "@/lib/catalog/mega-menu";
import type { CollectionRecord } from "@/lib/catalog/collections";
import type { StoreProducts } from "@/lib/catalog/repository";
import type { MerchProduct } from "@/lib/catalog/types";
import type { NavItemData } from "@/lib/site-config/navigation";
import { coveredByProducts, MEGA_ARTICLES_ID } from "@/lib/site-config/navigation";
import { megaForWorker, NAVBAR_BUDGET, withinBudget, type NavbarConfig } from "@/lib/site-config/navbar";
import { formatPrice } from "@/lib/format";
import type { MegaMenuData } from "@/lib/catalog/mega-menu";
import { sanitizeBundle } from "@/lib/site-config/sanitize";
import { buildSeedBundle } from "@/lib/site-config/seed";
import { validateScopeDoc, type ScopeDoc } from "@/lib/site-config/schema";

const catalog = vi.hoisted(() => ({ broken: false, units: null as Record<string, number> | null }));
// The showcase of cities, the city pages and the catalog come from the catalog snapshot; this test is about the menu's hierarchy.
vi.mock("@/lib/podio/server", () => ({ productSalesUnits: () => catalog.units }));
vi.mock("@/lib/catalog/city-journey", () => ({
  journeyPicks: () => [
    { name: "Porto Alegre", uf: "RS", slug: "porto-alegre" },
    { name: "Caxias do Sul", uf: "RS", slug: "caxias-do-sul" },
    { name: "Florianópolis", uf: "SC", slug: "florianopolis" },
  ],
}));
vi.mock("@/lib/catalog/resolver", () => ({ resolveCity: (_region: string, _uf: string, slug: string) => ({ families: [{ primary: { imageUrl: `https://gcp-images.majestic.ink.rsvcloud.com/images/product_v2/${slug}.jpg` } }] }) }));
const merch = (id: string): MerchProduct => ({ inkProductId: id, commerceStoreKey: "use-sul", regionSlug: "sul", name: `Produto ${id}`, slug: `p-${id}`, storeProductUrl: `https://www.usesul.com.br/usesul/product/p-${id}`, imageUrl: `https://gcp-images.majestic.ink.rsvcloud.com/images/product_v2/${id}.jpg`, price: 99.9, totalSalesCount: 0, syncedAt: "t" });
const products = (): StoreProducts => ({ merch: new Map(Array.from({ length: 60 }, (_, i) => [String(i + 1), merch(String(i + 1))])), cityDesigns: new Map() });
vi.mock("@/lib/catalog/repository", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/catalog/repository")>()),
  getCatalog: () => {
    if (catalog.broken) throw new Error("catalog not readable");
    return { productsOfStore: () => products() };
  },
}));

const rec = (id: number, name: string, position: number, ids: string[], over: Partial<CollectionRecord> = {}): CollectionRecord => ({
  id, name, slug: name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), position, isAvailable: true, reportedProductCount: ids.length, matchedCount: ids.length, merchCount: ids.length, cityDesignCount: 0, memberIds: ids, allMemberIds: ids, ...over,
});
const range = (from: number, to: number): string[] => Array.from({ length: to - from + 1 }, (_, i) => String(from + i));
const ref = (collectionId: number) => ({ store: "use-sul" as const, collectionId });
const states: NavItemData[] = [
  { label: "Rio Grande do Sul", href: "/sul/rs", badge: "RS", detail: "497 cidades", trackState: { state: "RS", region: "sul" } },
  { label: "Santa Catarina", href: "/sul/sc", badge: "SC", detail: "295 cidades", trackState: { state: "SC", region: "sul" } },
];

describe("the desktop's big menu: categories and what is inside them", () => {
  let dir: string;
  let filePath: string;
  const env = process.env;
  const write = (collections: CollectionRecord[]) => writeFile(filePath, JSON.stringify({ version: 2, stores: { "use-sul": { commerceStoreKey: "use-sul", syncedAt: "t", catalogSyncedAt: "c", totalCount: collections.length, collections } } }));
  const doc = (extra: Record<string, unknown> = {}): ScopeDoc =>
    ({ scope: "sul", collections: { enabled: [], stateCategories: [ref(1), ref(2), ref(3), ref(4)], descriptions: [{ ...ref(2), text: "Estampas dos estados" }], ...extra } }) as unknown as ScopeDoc;
  const inside = (menu: NonNullable<ReturnType<typeof megaMenu>>, id: string) => {
    const c = menu.categories.find((x) => x.id === id);
    return c?.kind === "collection" ? c.subcategories.map((s) => s.label) : null;
  };

  beforeEach(async () => {
    catalog.broken = false;
    catalog.units = null;
    dir = await mkdtemp(path.join(tmpdir(), "mega-menu-"));
    filePath = path.join(dir, "collections-snapshot.json");
    process.env = { ...env, CATALOG_SNAPSHOT_DIR: dir };
    await write([
      rec(1, "Seu Lugar", 1, range(1000, 1010), { merchCount: 0, cityDesignCount: 11 }), // made of city designs: its panel is the states
      rec(2, "Da Nossa Terra", 2, range(1, 10)),
      rec(3, "Fala Daqui", 3, range(20, 30)),
      rec(4, "Do Nosso Jeito", 4, range(40, 45)),
      rec(10, "Identidade", 10, ["1", "2", "3", "4", "20"]), // 4 with Da Nossa Terra, 1 with Fala Daqui
      rec(11, "Dizeres", 11, ["21", "22", "23", "1"]), // 3 with Fala Daqui, 1 with Da Nossa Terra
      rec(12, "Pré-treino Raiz", 12, ["50", "51", "52"]), // shares nothing with any category
      rec(13, "Natal", 13, ["1", "2", "3"]), // an occasion: the strip, never inside a category
      rec(14, "Kids", 14, ["41", "42", "43"]),
      rec(15, "Novidades", 15, ["1", "20", "40"]),
      rec(16, "ZZ - SU - ORIG - RS", 16, ["1", "2", "3", "4", "5"]), // INK segmentation, only for navigating
      rec(17, "Rio Grande do Sul", 17, ["1", "2", "3"]), // a state: "Seu Lugar" panel's
      rec(18, "Fé de Origem", 18, ["1", "2", "3"], { isAvailable: false }), // internal
    ]);
  });
  afterEach(async () => {
    process.env = env;
    await rm(dir, { recursive: true, force: true });
  });

  test("given the region's categories, then the menu is 'Produtos', lists them in the region's order with their description, and the city-made one as the states", () => {
    const menu = megaMenu("sul", doc(), states, filePath)!;
    expect(menu.label).toBe(MEGA_LABEL);
    expect(MEGA_LABEL).toBe("Produtos");
    expect(menu.categories.map((c) => [c.id, c.kind, c.detail ?? null])).toEqual([
      ["seu-lugar", "places", null],
      ["da-nossa-terra", "collection", "Estampas dos estados"],
      ["fala-daqui", "collection", null],
      ["do-nosso-jeito", "collection", null],
      [OTHERS_ID, "collection", null],
    ]);
    const places = menu.categories[0];
    if (places.kind !== "places") throw new Error("Seu Lugar must be the states");
    expect(places.places.map((p) => [p.uf, p.label, p.detail, p.cities.map((c) => c.href)])).toEqual([
      ["RS", "Rio Grande do Sul", "497 cidades", ["/sul/rs/porto-alegre", "/sul/rs/caxias-do-sul"]],
      ["SC", "Santa Catarina", "295 cidades", ["/sul/sc/florianopolis"]],
    ]);
  });

  test("given a collection the owner did not place, then it goes under the category it shares the most products with, and under none it shares nothing with: 'Mais coleções'", () => {
    const menu = megaMenu("sul", doc(), states, filePath)!;
    expect(inside(menu, "da-nossa-terra")).toEqual(["Identidade"]);
    expect(inside(menu, "fala-daqui")).toEqual(["Dizeres"]);
    expect(inside(menu, "do-nosso-jeito")).toEqual([]);
    expect(inside(menu, OTHERS_ID)).toEqual(["Pré-treino Raiz"]); // a new collection is never left out of the menu
    expect(menu.categories.find((c) => c.id === OTHERS_ID)?.href).toBeNull(); // it has no page of its own
  });

  test("given occasions and publics (Natal, Kids, Novidades), then they are the line under the menu in the sketch's order, never inside a category", () => {
    const menu = megaMenu("sul", doc(), states, filePath)!;
    expect(menu.strip.map((l) => l.label)).toEqual(["Novidades", "Kids", "Natal"]);
    expect(menu.strip.every((l) => l.href.startsWith("/sul/colecoes/"))).toBe(true);
    const all = menu.categories.flatMap((c) => (c.kind === "collection" ? c.subcategories.map((s) => s.label) : []));
    expect(all).not.toContain("Natal");
    expect(all).not.toContain("Kids");
  });

  test("given collections named ZZ (INK segmentations only for navigating), a state's collection and an internal one, then none is ever in the menu, wherever it came from", () => {
    const everywhere = doc({
      stateCategories: [ref(1), ref(2), ref(16)], // a ZZ made a category by hand
      stateSubcategories: { hidden: [], added: [ref(16), ref(18)] }, // and brought in as a subcategory, with an internal one
      productsMenu: [{ ...ref(16), place: 2 }], // and placed inside a category
    });
    const menu = megaMenu("sul", everywhere, states, filePath)!;
    const names = [...menu.categories.flatMap((c) => [c.label, ...(c.kind === "collection" ? c.subcategories.map((s) => s.label) : [])]), ...menu.strip.map((l) => l.label)];
    expect(names.filter((n) => /^ZZ|Rio Grande do Sul|Fé de Origem/.test(n))).toEqual([]);
    expect(isNavigationOnly({ name: "ZZ - NO - TRACO - AC" })).toBe(true);
    expect(isNavigationOnly({ name: "Zazá" })).toBe(false);
    const overview = productsMenuOverview("sul", everywhere, filePath)!;
    expect(overview.rows.map((r) => r.name)).not.toContain("ZZ - SU - ORIG - RS");
  });

  test("given the owner's decisions, then they win over the automatic placement: inside another category, out of the menu, into the strip", () => {
    const decided = doc({ productsMenu: [{ ...ref(10), place: 3 }, { ...ref(11), place: "none" }, { ...ref(12), place: "strip" }, { ...ref(14), place: 4 }] });
    const menu = megaMenu("sul", decided, states, filePath)!;
    expect(inside(menu, "da-nossa-terra")).toEqual([]); // Identidade was moved away
    expect(inside(menu, "fala-daqui")).toEqual(["Identidade"]); // ... to Fala Daqui; Dizeres is out of the menu
    expect(inside(menu, "do-nosso-jeito")).toEqual(["Kids"]); // Kids left the strip for a category
    expect(menu.categories.some((c) => c.id === OTHERS_ID)).toBe(false); // Pré-treino Raiz is decided too: nothing is left over
    expect(menu.strip.map((l) => l.label)).toEqual(["Novidades", "Natal", "Pré-treino Raiz"]); // the sketch's own first, then the owner's
  });

  test("given a decision that points to something that is no longer a category, then it is as if the owner had not decided, and the collection is never dropped", () => {
    const stale = doc({ productsMenu: [{ ...ref(10), place: 999 }, { ...ref(11), place: 1 }, { ...ref(12), place: 10 }] }); // gone, the city-made category, a collection
    const menu = megaMenu("sul", stale, states, filePath)!;
    expect(inside(menu, "da-nossa-terra")).toEqual(["Identidade"]);
    expect(inside(menu, "fala-daqui")).toEqual(["Dizeres"]);
    expect(inside(menu, OTHERS_ID)).toEqual(["Pré-treino Raiz"]);
    const overview = productsMenuOverview("sul", stale, filePath)!;
    expect(overview.rows.map((r) => [r.name, r.choice, r.where, r.inside])).toEqual([
      ["Identidade", "auto", "inside", "Da Nossa Terra"],
      ["Dizeres", "auto", "inside", "Fala Daqui"],
      ["Pré-treino Raiz", "auto", "others", null],
      ["Natal", "auto", "strip", null],
      ["Kids", "auto", "strip", null],
      ["Novidades", "auto", "strip", null],
    ]);
  });

  test("given the panel's overview, then the parents are the categories that can hold collections and each row says what the owner chose", () => {
    const overview = productsMenuOverview("sul", doc({ productsMenu: [{ ...ref(10), place: 3 }, { ...ref(13), place: "none" }] }), filePath)!;
    expect(overview.parents).toEqual([{ id: 2, name: "Da Nossa Terra" }, { id: 3, name: "Fala Daqui" }, { id: 4, name: "Do Nosso Jeito" }]); // never "Seu Lugar"
    expect(overview.rows.find((r) => r.name === "Identidade")).toMatchObject({ choice: 3, where: "inside", inside: "Fala Daqui" });
    expect(overview.rows.find((r) => r.name === "Natal")).toMatchObject({ choice: "none", where: "none" });
    expect(overview.rows.find((r) => r.name === "Dizeres")).toMatchObject({ choice: "auto", where: "inside", inside: "Fala Daqui" });
  });

  test("given a tie in shared products, then the category that comes first wins", async () => {
    await write([rec(2, "Da Nossa Terra", 2, ["1", "2", "3"]), rec(3, "Fala Daqui", 3, ["4", "5", "6"]), rec(10, "Empatada", 10, ["1", "4", "7"])]);
    const menu = megaMenu("sul", doc({ stateCategories: [ref(2), ref(3)] }), [], filePath)!;
    expect(inside(menu, "da-nossa-terra")).toEqual(["Empatada"]);
  });

  test("given nothing published or no category with a page, then there is no big menu and the header keeps its two dropdowns", () => {
    expect(megaMenu("sul", undefined, states, filePath)).toBeNull();
    expect(megaMenu("sul", doc({ stateCategories: [ref(999)] }), states, filePath)).toBeNull();
  });
});

describe("a category with nothing inside shows its best sellers, with their price", () => {
  let dir: string;
  let filePath: string;
  const env = process.env;
  const doc = (extra: Record<string, unknown> = {}) => ({ scope: "sul", collections: { enabled: [], stateCategories: [ref(1), ref(2), ref(3)], ...extra } }) as unknown as ScopeDoc;
  beforeEach(async () => {
    catalog.broken = false;
    catalog.units = null;
    dir = await mkdtemp(path.join(tmpdir(), "mega-menu-best-"));
    filePath = path.join(dir, "collections-snapshot.json");
    process.env = { ...env, CATALOG_SNAPSHOT_DIR: dir };
    const collections = [
      rec(1, "Seu Lugar", 1, range(1000, 1010), { merchCount: 0, cityDesignCount: 11 }),
      rec(2, "Do Nosso Jeito", 2, range(1, 12)), // nothing inside it
      rec(3, "Fala Daqui", 3, range(20, 30)), // has a collection inside it
      rec(10, "Dizeres", 10, ["21", "22", "23"]),
    ];
    await writeFile(filePath, JSON.stringify({ version: 2, stores: { "use-sul": { commerceStoreKey: "use-sul", syncedAt: "t", catalogSyncedAt: "c", totalCount: collections.length, collections } } }));
  });
  afterEach(async () => {
    process.env = env;
    await rm(dir, { recursive: true, force: true });
  });
  const category = (menu: NonNullable<ReturnType<typeof megaMenu>>, id: string) => {
    const c = menu.categories.find((x) => x.id === id);
    if (c?.kind !== "collection") throw new Error(`${id} must be a collection`);
    return c;
  };

  test("given the last 30 days' sales, then the cards are the best sellers first, with their price, and the category with something inside has none", () => {
    catalog.units = { "9": 7, "4": 3 };
    const menu = megaMenu("sul", doc(), states, filePath)!;
    const jeito = category(menu, "do-nosso-jeito");
    expect(jeito.bestRanked).toBe(true);
    expect(jeito.best.length).toBe(6);
    expect(jeito.best.slice(0, 2).map((p) => p.name)).toEqual(["Produto 9", "Produto 4"]);
    expect(jeito.best[0]).toEqual({ id: "9", name: "Produto 9", href: "https://www.usesul.com.br/usesul/product/p-9", imageUrl: "https://gcp-images.majestic.ink.rsvcloud.com/images/product_v2/9.jpg", price: formatPrice(99.9) });
    const fala = category(menu, "fala-daqui");
    expect(fala.subcategories.map((s) => s.label)).toEqual(["Dizeres"]);
    expect(fala.best).toEqual([]); // it has a collection inside: that is its panel
  });

  test("given no sales known, then the cards are the collection's first products and the menu calls them 'em destaque' (never 'mais vendidos')", () => {
    catalog.units = null;
    const jeito = category(megaMenu("sul", doc(), states, filePath)!, "do-nosso-jeito");
    expect(jeito.bestRanked).toBe(false);
    expect(jeito.best.slice(0, 3).map((p) => p.name)).toEqual(["Produto 1", "Produto 2", "Produto 3"]);
  });

  test("given the owner arranged the collection, then the cards follow that arrangement and leave the hidden ones out; a catalog that cannot be read leaves the panel as it was", () => {
    catalog.units = { "9": 7 };
    const arranged = doc({ arrangements: [{ ...ref(2), productIds: ["3"], hiddenIds: ["9"] }] });
    const jeito = category(megaMenu("sul", arranged, states, filePath)!, "do-nosso-jeito");
    expect(jeito.best[0].name).toBe("Produto 3");
    expect(jeito.best.map((p) => p.name)).not.toContain("Produto 9");
    catalog.broken = true;
    expect(category(megaMenu("sul", doc(), states, filePath)!, "do-nosso-jeito").best).toEqual([]);
  });
});

describe("the strip of pictures under the open menu", () => {
  let dir: string;
  let filePath: string;
  const env = process.env;
  const doc = (extra: Record<string, unknown> = {}) => ({ scope: "sul", collections: { enabled: [], stateCategories: [ref(1), ref(2)], ...extra } }) as unknown as ScopeDoc;
  beforeEach(async () => {
    catalog.broken = false;
    dir = await mkdtemp(path.join(tmpdir(), "mega-menu-thumbs-"));
    filePath = path.join(dir, "collections-snapshot.json");
    process.env = { ...env, CATALOG_SNAPSHOT_DIR: dir };
    const collections = [rec(1, "Seu Lugar", 1, range(1000, 1010), { merchCount: 0, cityDesignCount: 11 }), rec(2, "Da Nossa Terra", 2, range(1, 20))];
    await writeFile(filePath, JSON.stringify({ version: 2, stores: { "use-sul": { commerceStoreKey: "use-sul", syncedAt: "t", catalogSyncedAt: "c", totalCount: 2, collections } } }));
  });
  afterEach(async () => {
    catalog.broken = false;
    process.env = env;
    await rm(dir, { recursive: true, force: true });
  });

  test("given a category of collections, then its pictures are the first products of its page (the region's arrangement, hidden ones out), few and light", () => {
    const menu = megaMenu("sul", doc({ arrangements: [{ ...ref(2), hiddenIds: ["1"], productIds: ["5"] }] }), states, filePath)!;
    const terra = menu.categories.find((c) => c.id === "da-nossa-terra")!;
    expect(terra.thumbs.length).toBe(14);
    expect(terra.thumbs[0]).toEqual({ name: "Produto 5", href: "https://www.usesul.com.br/usesul/product/p-5", imageUrl: "https://gcp-images.majestic.ink.rsvcloud.com/images/product_v2/5.jpg" });
    expect(terra.thumbs.map((t) => t.name)).not.toContain("Produto 1");
  });

  test("given the cities of 'Seu Lugar', then the pictures are one design of each city listed, taking turns between the states", () => {
    const menu = megaMenu("sul", doc(), states, filePath)!;
    expect(menu.categories[0].thumbs.map((t) => [t.name, t.href])).toEqual([
      ["Porto Alegre · RS", "/sul/rs/porto-alegre"],
      ["Florianópolis · SC", "/sul/sc/florianopolis"],
      ["Caxias do Sul · RS", "/sul/rs/caxias-do-sul"],
    ]);
  });

  test("given a catalog that cannot be read, then the menu still comes, without pictures", () => {
    catalog.broken = true;
    const menu = megaMenu("sul", doc(), states, filePath)!;
    expect(menu.categories.length).toBe(2);
    expect(menu.categories.every((c) => c.thumbs.length === 0 || c.id === "seu-lugar")).toBe(true);
    expect(menu.categories.find((c) => c.id === "da-nossa-terra")!.thumbs).toEqual([]);
  });
});

describe("the owner's placement in the document", () => {
  const seed = () => buildSeedBundle({ metaPixelId: null, ga4MeasurementId: null });
  const sul = (): ScopeDoc => structuredClone(seed().docs.sul);
  const ctx = { newId: () => "t1" };
  const place = (d: ScopeDoc, collectionId: number, where: "auto" | "strip" | "none" | number) => applyOp(d, { type: "set-products-menu-place", store: "use-sul", collectionId, place: where }, ctx);

  test("given a placement, then only the departure from automatic is stored, and going back to automatic leaves no trace", () => {
    const a = place(sul(), 10, 3);
    if (!a.ok) throw new Error(a.errors.join());
    const b = place(a.doc, 11, "none");
    if (!b.ok) throw new Error(b.errors.join());
    expect(b.doc.collections?.productsMenu).toEqual([{ ...ref(10), place: 3 }, { ...ref(11), place: "none" }]);
    const moved = place(b.doc, 10, "strip");
    expect(moved.ok && moved.doc.collections?.productsMenu).toEqual([{ ...ref(11), place: "none" }, { ...ref(10), place: "strip" }]); // one entry per collection
    const back = place(place(b.doc, 10, "auto").ok ? (place(b.doc, 10, "auto") as { ok: true; doc: ScopeDoc }).doc : b.doc, 11, "auto");
    expect(back.ok && back.doc.collections?.productsMenu).toBeUndefined();
    expect(back.ok && validateScopeDoc(back.doc).ok).toBe(true);
  });

  test("given a place that is not a category id, 'strip' or 'none', or the collection inside itself, then the document refuses it; the global scope has no collections", () => {
    expect(place(sul(), 10, 0).ok).toBe(false);
    expect(place(sul(), 10, 10).ok).toBe(false);
    const bad = sul();
    bad.collections = { enabled: [], productsMenu: [{ ...ref(10), place: "fora" as unknown as "none" }] };
    expect(validateScopeDoc(bad).ok).toBe(false);
    bad.collections = { enabled: [], productsMenu: [{ ...ref(10), place: 2, extra: 1 } as never] };
    expect(validateScopeDoc(bad).ok).toBe(false);
    expect(applyOp(structuredClone(seed().docs.global), { type: "set-products-menu-place", store: "use-sul", collectionId: 10, place: 2 }, ctx).ok).toBe(false);
  });

  test("given a published document with placements, then reading it back keeps them (a field the reader dropped would wipe the owner's menu)", () => {
    const bundle = seed();
    const placed = place(bundle.docs.sul, 10, 3);
    if (!placed.ok) throw new Error(placed.errors.join());
    const raw = structuredClone(bundle) as unknown as { docs: Record<string, ScopeDoc> };
    raw.docs.sul = placed.doc;
    const read = sanitizeBundle(raw, bundle);
    expect(read.bundle?.docs.sul.collections?.productsMenu).toEqual([{ ...ref(10), place: 3 }]);
    expect(read.diagnostics.filter((d) => /collections/.test(d))).toEqual([]);
  });

  test("given a short description with the placement, then only that collection's description changes: the others stay, an empty one removes it, a long one is refused", () => {
    const withNotes = sul();
    withNotes.collections = { enabled: [], descriptions: [{ ...ref(3), text: "Frases & Expressões" }, { ...ref(7), text: "Outra" }] };
    const a = applyOp(withNotes, { type: "set-products-menu-place", ...ref(10), place: "auto", note: "  Frases   do dia  a dia " }, ctx);
    if (!a.ok) throw new Error(a.errors.join());
    expect(a.doc.collections?.descriptions).toEqual([{ ...ref(3), text: "Frases & Expressões" }, { ...ref(7), text: "Outra" }, { ...ref(10), text: "Frases do dia a dia" }]);
    expect(a.doc.collections?.productsMenu).toBeUndefined(); // "auto" with a description leaves no placement behind
    const left = applyOp(a.doc, { type: "set-products-menu-place", ...ref(10), place: 3 }, ctx); // no `note`: the description is left alone
    expect(left.ok && left.doc.collections?.descriptions).toEqual(a.doc.collections?.descriptions);
    const cleared = applyOp(a.doc, { type: "set-products-menu-place", ...ref(10), place: "auto", note: "   " }, ctx);
    expect(cleared.ok && cleared.doc.collections?.descriptions).toEqual([{ ...ref(3), text: "Frases & Expressões" }, { ...ref(7), text: "Outra" }]);
    expect(applyOp(a.doc, { type: "set-products-menu-place", ...ref(10), place: "auto", note: "x".repeat(81) }, ctx).ok).toBe(false);
    const alone = applyOp(sul(), { type: "set-products-menu-place", ...ref(10), place: "auto", note: "Única" }, ctx);
    const gone = alone.ok ? applyOp(alone.doc, { type: "set-products-menu-place", ...ref(10), place: "auto", note: "" }, ctx) : alone;
    expect(gone.ok && gone.doc.collections?.descriptions).toBeUndefined(); // the last description leaves no empty list
  });

  test("given a placement, then the publish screen lists it, so an edit of only this field can be published", () => {
    const a = place(sul(), 10, 3);
    if (!a.ok) throw new Error(a.errors.join());
    const names = (r: { collectionId: number }) => ({ 10: "Identidade", 3: "Fala Daqui" })[r.collectionId as 10 | 3] ?? null;
    expect(diffDocs(sul(), a.doc, names).map((c) => c.text)).toEqual(["Menu Produtos: “Identidade” fica dentro de “Fala Daqui”"]);
    const b = place(a.doc, 10, "none");
    if (!b.ok) throw new Error(b.errors.join());
    expect(diffDocs(a.doc, b.doc, names).map((c) => c.text)).toEqual(["Menu Produtos: “Identidade” sai do menu"]);
    expect(diffDocs(b.doc, sul(), names).map((c) => c.text)).toEqual(["Menu Produtos: “Identidade” volta ao automático"]);
  });
});

describe("the phone menu without 'Comprar'", () => {
  test("given the home's own shortcuts, then 'Produtos' covers them on a phone; a page or a section the owner chose is kept as a row", () => {
    for (const covered of ["/sul#estados", "/sul#fala", "/sul#estilos"]) expect(coveredByProducts(covered), covered).toBe(true);
    for (const kept of ["/sul/personalizar", "/sul#canecas", "/sul#black-friday", "/sul/colecoes/natal"]) expect(coveredByProducts(kept), kept).toBe(false);
  });
});

describe("the Artigos group of the big menu (Canecas, Ecobags, and what comes next)", () => {
  const base: MegaMenuData = {
    label: "Produtos",
    categories: [
      { kind: "collection", id: "fala-daqui", label: "Fala Daqui", href: "/sul/colecoes/fala-daqui", subcategories: [], thumbs: [], best: [], bestRanked: false },
      { kind: "collection", id: OTHERS_ID, label: "Mais coleções", href: null, subcategories: [{ label: "Pré-treino", href: "/sul/colecoes/pre-treino" }], thumbs: [], best: [], bestRanked: false },
    ],
    strip: [],
  };
  const kinds = [{ label: "Canecas", href: "/sul/canecas" }, { label: "Ecobags", href: "/sul/ecobags" }];

  test("given two kinds, then Artigos is a group with one card per kind (its own page), sitting before 'Mais coleções', with the owner's title", () => {
    const out = withArticles(base, { label: "Artigos da casa", items: kinds })!;
    expect(out.categories.map((c) => c.id)).toEqual(["fala-daqui", MEGA_ARTICLES_ID, OTHERS_ID]);
    const group = out.categories[1];
    if (group.kind !== "collection") throw new Error("the group is a collection group (the only kind the INK Worker's payload knows besides places)");
    expect(group).toMatchObject({ label: "Artigos da casa", href: null, detail: "Compra à parte, pela Uma Penca", thumbs: [], best: [] });
    expect(group.subcategories).toEqual([
      { label: "Canecas", href: "/sul/canecas", detail: "Canecas com as nossas estampas" },
      { label: "Ecobags", href: "/sul/ecobags", detail: "Ecobags com as nossas estampas" },
    ]);
    expect(base.categories.length).toBe(2); // the memoised menu is never changed
  });

  test("given a future kind, then it shows up without anything listing the kinds here; given no 'Mais coleções', the group goes last", () => {
    const out = withArticles({ ...base, categories: base.categories.slice(0, 1) }, { label: "Artigos", items: [...kinds, { label: "Almofadas", href: "/sul/almofadas" }] })!;
    expect(out.categories.map((c) => c.id)).toEqual(["fala-daqui", MEGA_ARTICLES_ID]);
    expect((out.categories[1] as { subcategories: { label: string }[] }).subcategories.map((s) => s.label)).toEqual(["Canecas", "Ecobags", "Almofadas"]);
  });

  test("given no kind (none in the region, or the owner hid the block), or no menu, then the menu is exactly what it was; and it is never added twice", () => {
    expect(withArticles(base, { label: "Artigos", items: [] })).toBe(base);
    expect(withArticles(null, { label: "Artigos", items: kinds })).toBeNull();
    const once = withArticles(base, { label: "Artigos", items: kinds })!;
    expect(withArticles(once, { label: "Artigos", items: kinds })).toBe(once);
  });

  test("given pictures of the articles, then the group carries them (each to its kind's page) and the Worker's copy turns them into small images of the site's optimizer", () => {
    const pictures = [{ name: "Caneca Lá de Bagé | RS", href: "/sul/canecas", imageUrl: "https://umapenca.imgix.net/426949/29a74b83-76b8-42a4-a873-f1d3bcab0255.jpg?auto=compress,format&cs=origin&q=65" }];
    const out = withArticles(base, { label: "Artigos", items: kinds, thumbs: pictures })!;
    const group = out.categories.find((c) => c.id === MEGA_ARTICLES_ID)!;
    expect(group.thumbs).toEqual(pictures);
    const worker = megaForWorker(out, [], "https://www.useorigens.com.br").categories.find((c) => c.id === MEGA_ARTICLES_ID)!;
    expect(worker.thumbs).toEqual([{
      name: "Caneca Lá de Bagé | RS",
      url: "https://www.useorigens.com.br/sul/canecas",
      image: "https://www.useorigens.com.br/_next/image?url=https%3A%2F%2Fumapenca.imgix.net%2F426949%2F29a74b83-76b8-42a4-a873-f1d3bcab0255.jpg%3Fauto%3Dcompress%2Cformat%26cs%3Dorigin%26q%3D65&w=256&q=70",
    }]);
    expect(withArticles(base, { label: "Artigos", items: kinds })!.categories.find((c) => c.id === MEGA_ARTICLES_ID)!.thumbs).toEqual([]); // no pictures given: none
  });

  test("given the group, then the Worker's copy carries it as an ordinary group (no new kind, no page of its own, no pictures) with the pages as absolute addresses, and the phone's extra rows no longer carry the articles", () => {
    const out = megaForWorker(withArticles(base, { label: "Artigos", items: kinds })!, [], "https://www.useorigens.com.br");
    const group = out.categories.find((c) => c.id === MEGA_ARTICLES_ID)!;
    expect(group).toMatchObject({ kind: "collection", url: null, thumbs: [], places: [] });
    expect(group.subcategories.map((s) => s.url)).toEqual(["https://www.useorigens.com.br/sul/canecas", "https://www.useorigens.com.br/sul/ecobags"]);
    expect(out.extra).toEqual([]);
    expect(MEGA_ARTICLES_ID).toMatch(/^[a-z0-9][a-z0-9-]{0,80}$/); // the id rule of the Worker's gateway
  });
});

describe("the best sellers in the Worker's copy, and the size the Worker can read", () => {
  const product = (n: number, extra: Record<string, unknown> = {}) => ({ id: `${n}`, name: `Produto ${n} ${"x".repeat(100)}`, href: `https://loja.useorigens.com.br/useorigens/product/p-${n}`, imageUrl: `https://gcp-images.majestic.ink.rsvcloud.com/cache/${"a".repeat(31)}${n}.jpg`, price: "R$ 109,90", ...extra });
  const menu = (best: ReturnType<typeof product>[], ranked: boolean): MegaMenuData => ({
    label: "Produtos",
    categories: [{ kind: "collection", id: "do-nosso-jeito", label: "Do Nosso Jeito", href: "/sul/colecoes/do-nosso-jeito", subcategories: [], thumbs: [], best, bestRanked: ranked }],
    strip: [],
  });

  test("given a category with nothing inside, then the Worker gets up to six cards (name cut, INK page, small photo, the price and the old price only on sale) and whether they are ranked", () => {
    const out = megaForWorker(menu(Array.from({ length: 8 }, (_, i) => product(i + 1, i === 0 ? { listPrice: "R$ 129,90", price: "R$ 89,90" } : {})), true), [], "https://www.useorigens.com.br").categories[0];
    expect(out.best).toHaveLength(6);
    expect(out.bestRanked).toBe(true);
    expect(out.best![0]).toEqual({ id: "1", name: `Produto 1 ${"x".repeat(70)}`, url: "https://loja.useorigens.com.br/useorigens/product/p-1", image: `https://www.useorigens.com.br/_next/image?url=${encodeURIComponent(`https://gcp-images.majestic.ink.rsvcloud.com/cache/${"a".repeat(31)}1.jpg`)}&w=256&q=70`, price: "R$ 89,90", listPrice: "R$ 129,90" });
    expect(out.best![1]).not.toHaveProperty("listPrice");
  });

  test("given a category with no cards (it has a collection inside, or nothing sells), then the Worker's category has no `best` at all, never an empty list for the loader to read", () => {
    const category = megaForWorker(menu([], false), [], "https://www.useorigens.com.br").categories[0];
    expect(category).not.toHaveProperty("best");
    expect(category).not.toHaveProperty("bestRanked");
  });

  const config = (cards: number, pictures: number): NavbarConfig => {
    const category = (i: number) => ({ id: `c${i}`, kind: "collection" as const, label: `C${i}`, url: null, subcategories: [], places: [], thumbs: Array.from({ length: pictures }, (_, n) => ({ name: "x".repeat(80), url: `https://www.useorigens.com.br/p/${n}`, image: `https://www.useorigens.com.br/_next/image?url=${"a".repeat(240)}&w=256&q=70` })), best: Array.from({ length: cards }, (_, n) => ({ id: `${n}`, name: "x".repeat(80), url: `https://loja.useorigens.com.br/useorigens/product/${"p".repeat(60)}${n}`, image: `https://www.useorigens.com.br/_next/image?url=${"a".repeat(240)}&w=256&q=70`, price: "R$ 109,90" })), bestRanked: true });
    return { v: 2, region: "sul", states: [], top: [], more: [], site: { mega: { label: "Produtos", categories: Array.from({ length: 8 }, (_, i) => category(i)), strip: [], extra: [] } } } as unknown as NavbarConfig;
  };

  test("given a payload past the Worker's 64 KiB, then the cards go first, then the pictures; one within the budget is returned as it is", () => {
    const small = config(0, 2);
    expect(withinBudget(small)).toBe(small);
    const heavy = config(6, 8);
    expect(JSON.stringify(heavy).length).toBeGreaterThan(NAVBAR_BUDGET);
    const noCards = withinBudget(heavy);
    expect(JSON.stringify(noCards).length).toBeLessThanOrEqual(NAVBAR_BUDGET);
    expect(noCards.site!.mega!.categories.every((c) => !("best" in c) && c.thumbs.length === 8)).toBe(true); // the cards were enough
    const huge = config(6, 8);
    const sizes: number[] = [];
    const out = withinBudget(huge, (value) => { const n = JSON.stringify(value).length; sizes.push(n); return n + 40_000; }); // pretend each step is still too big
    expect(out.site!.mega!.categories.every((c) => !("best" in c) && c.thumbs.length === 0)).toBe(true); // then the pictures too
    expect(NAVBAR_BUDGET).toBeLessThan(65_536); // always under the Worker's own cap
  });
});

describe("the Worker's copy of the menu (site.mega of /api/navbar)", () => {
  const thumb = (n: number) => ({ name: `Produto ${n} ${"x".repeat(90)}`, href: n % 2 ? `https://loja.useorigens.com.br/useorigens/product/p-${n}` : `/sul/rs/cidade-${n}`, imageUrl: `https://gcp-images.majestic.ink.rsvcloud.com/images/product_v2/main_image/${n}.jpg` });
  const menu: MegaMenuData = {
    label: "Produtos",
    categories: [
      { kind: "places", id: "seu-lugar", label: "Seu Lugar", href: "/sul/colecoes/seu-lugar", detail: "Todas as cidades do Sul", places: [{ uf: "RS", label: "Rio Grande do Sul", href: "/sul/rs", detail: "497 cidades", cities: [{ label: "Porto Alegre", href: "/sul/rs/porto-alegre" }], trackState: { state: "RS", region: "sul" } }], thumbs: [thumb(1)] },
      { kind: "collection", id: "fala-daqui", label: "Fala Daqui", href: "/sul/colecoes/fala-daqui", subcategories: [{ label: "Dizeres", href: "/sul/colecoes/dizeres", detail: "Frases" }], thumbs: Array.from({ length: 14 }, (_, i) => thumb(i + 1)), best: [], bestRanked: false },
      { kind: "collection", id: "mais-colecoes", label: "Mais coleções", href: null, subcategories: [{ label: "Pré-treino", href: "/sul/colecoes/pre-treino" }], thumbs: [], best: [], bestRanked: false },
    ],
    strip: [{ label: "Natal", href: "/sul/colecoes/natal" }],
  };
  const out = megaForWorker(menu, [{ label: "Personalize", href: "/sul/personalizar" }], "https://www.useorigens.com.br");

  test("given the site's menu, then every address is absolute and the shapes are the same for every category, with the unused list empty", () => {
    expect(out.categories.map((c) => [c.id, c.kind, c.url, c.subcategories.length, c.places.length])).toEqual([
      ["seu-lugar", "places", "https://www.useorigens.com.br/sul/colecoes/seu-lugar", 0, 1],
      ["fala-daqui", "collection", "https://www.useorigens.com.br/sul/colecoes/fala-daqui", 1, 0],
      ["mais-colecoes", "collection", null, 1, 0],
    ]);
    expect(out.categories[0].places[0]).toEqual({ uf: "RS", label: "Rio Grande do Sul", url: "https://www.useorigens.com.br/sul/rs", detail: "497 cidades", cities: [{ label: "Porto Alegre", url: "https://www.useorigens.com.br/sul/rs/porto-alegre" }] });
    expect(out.strip).toEqual([{ label: "Natal", url: "https://www.useorigens.com.br/sul/colecoes/natal" }]);
    expect(out.extra).toEqual([{ label: "Personalize", url: "https://www.useorigens.com.br/sul/personalizar" }]); // the rows Produtos adds to the phone
    expect(JSON.stringify(out)).not.toMatch(/trackState/); // nothing the page needs only for tracking
  });

  test("given many pictures, then the Worker gets a handful, their names are short, and their images come small from the site's optimizer", () => {
    const pictures = out.categories[1].thumbs;
    expect(pictures.length).toBe(8);
    expect(pictures[0].name.length).toBeLessThanOrEqual(80);
    expect(pictures[0].image).toBe("https://www.useorigens.com.br/_next/image?url=https%3A%2F%2Fgcp-images.majestic.ink.rsvcloud.com%2Fimages%2Fproduct_v2%2Fmain_image%2F1.jpg&w=256&q=70");
    // A product stays the INK page it is; a page of the site gets the site's origin.
    expect(pictures.map((t) => t.url).slice(0, 2)).toEqual(["https://loja.useorigens.com.br/useorigens/product/p-1", "https://www.useorigens.com.br/sul/rs/cidade-2"]);
  });
});

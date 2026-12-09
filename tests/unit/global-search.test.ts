import { describe, expect, test } from "vitest";
import type { CollectionRecord } from "@/lib/catalog/collections";
import type { CityFamilyEntry, Catalog } from "@/lib/catalog/repository";
import { DESIGN_FAMILIES } from "@/lib/catalog/families";
import type { CityDesignBinding } from "@/lib/catalog/types";
import { localitiesOfRegion } from "@/lib/geo/localities";
import { REGIONS, type RegionSlug } from "@/lib/geo/regions";
import { placeSearchCopy } from "@/lib/search/copy";
import { prepareGlobalDocs, searchGlobal, type GlobalDoc } from "@/lib/search/global";
import { buildGlobalDocs, cityCollectionIds, clusterPieces } from "@/lib/search/global-index";
import { validateScopeDoc, type Customizer, type PublishedBundle, type ScopeDoc } from "@/lib/site-config/schema";
import { buildSeedBundle } from "@/lib/site-config/seed";
import { applyOp } from "@/lib/admin/draft-ops";
import { diffDocs } from "@/lib/admin/diff";
import { searchShowsDesigns, validateSearch } from "@/lib/site-config/search-schema";
import type { UmaPencaArticle } from "@/lib/umapenca/types";
import { indexOf, tuple } from "./garment-index-fixture";

const place = (region: RegionSlug, name: string, uf: string) => {
  const p = localitiesOfRegion(region).find((l) => l.name === name && l.uf === uf);
  if (!p) throw new Error(`no ${name}/${uf}`);
  return p;
};
const TIJUCAS = place("sul", "Tijucas", "SC");
const TIJUCAS_SUL = place("sul", "Tijucas do Sul", "PR");
const BAGE = place("sul", "Bagé", "RS");
const GOIANIA = place("centro-oeste", "Goiânia", "GO");
const family = (id: string) => DESIGN_FAMILIES.find((f) => f.id === id)!;

let nextId = 1000;
function binding(cityId: string, familyId: string, cluster: string | null, price = 94, store: CityDesignBinding["commerceStoreKey"] = "use-sul"): CityDesignBinding {
  const id = String(nextId++);
  const host = store === "use-centro" ? "www.usecentro.com.br/usecentro" : "www.usesul.com.br/usesul";
  return {
    cityId, designFamily: familyId as CityDesignBinding["designFamily"], designVariant: "base", isPrimary: true, priority: 0, productClusterId: cluster,
    commerceStoreKey: store, inkProductId: id, slug: `p-${id}`, storeProductUrl: `https://${host}/product/p-${id}`,
    imageUrl: `https://gcp-images.majestic.ink.rsvcloud.com/images/product_v2/${id}.jpg`, price, syncedAt: "2026-10-01T00:00:00Z", totalSalesCount: 5,
  } as CityDesignBinding;
}

/** The smallest `Catalog` the index reads: covered localities and their family entries. */
function catalogOf(entries: Record<string, CityFamilyEntry[]>): Catalog {
  const ids = new Set(Object.keys(entries));
  return {
    syncedAt: "2026-10-01T00:00:00Z",
    cityFamilies: (id: string) => entries[id] ?? [],
    coveredLocalityIds: () => ids,
    merch: () => [],
  } as unknown as Catalog;
}
const entry = (b: CityDesignBinding): CityFamilyEntry => ({ family: family(b.designFamily), primary: b, variants: [] });

// Bagé · Traço sold as 10 pieces (classic + 9 garment types of ONE product_cluster_id); another cluster nearby must not leak in.
const bageTraco = binding(BAGE.id, "traco", "c-bage-traco", 94);
const garmentIndex = indexOf({
  "use-sul": {
    "c-bage-traco": [2, 8, 23, 28, 72, 119, 120, 165, 178].map((t, i) => tuple(t, String(9000 + i), `bage-traco-${t}`, t === 72 ? 89.9 : 109)),
    "c-other": [tuple(178, "9100", "other-oversized", 50)],
  },
});
const sulCatalog = catalogOf({
  [TIJUCAS.id]: [entry(binding(TIJUCAS.id, "ponto-de-origem", null, 89)), entry(binding(TIJUCAS.id, "traco", null))],
  [TIJUCAS_SUL.id]: [entry(binding(TIJUCAS_SUL.id, "ponto-de-origem", null))],
  [BAGE.id]: [entry(bageTraco)],
});
const coCatalog = catalogOf({ [GOIANIA.id]: [entry(binding(GOIANIA.id, "traco", null, 94, "use-centro"))] });

const seed = buildSeedBundle();
const sulDoc = (pages: ScopeDoc["pages"]): ScopeDoc => ({ ...structuredClone(seed.docs.sul), pages });
const page = (slug: string, title: string, archived = false) => ({
  id: `pg-${slug}`, kind: "hotpage" as const, slug, title, archived, version: 1,
  seo: { indexable: false, description: `Especial ${title}` }, sections: [],
}) as unknown as NonNullable<ScopeDoc["pages"]>[number];
const collection = (id: number, name: string, isAvailable: boolean): CollectionRecord =>
  ({ id, name, slug: name.toLowerCase().replace(/\s+/g, "-"), position: id, isAvailable, reportedProductCount: 20, matchedCount: 20, merchCount: 20, cityDesignCount: 0, memberIds: [] }) as CollectionRecord;

function index(opts: { pages?: ScopeDoc["pages"]; collections?: CollectionRecord[]; regions?: RegionSlug[] } = {}) {
  const regions = opts.regions ?? ["sul", "centro-oeste"];
  const map = new Map<RegionSlug, ReturnType<typeof prepareGlobalDocs>>();
  if (regions.includes("sul")) {
    map.set("sul", prepareGlobalDocs(buildGlobalDocs({ region: "sul", catalog: sulCatalog, garmentIndex, doc: sulDoc(opts.pages ?? []), collections: opts.collections ?? [], umaPencaKinds: [] })));
  }
  if (regions.includes("centro-oeste")) {
    map.set("centro-oeste", prepareGlobalDocs(buildGlobalDocs({ region: "centro-oeste", catalog: coCatalog, garmentIndex, collections: [], umaPencaKinds: [] })));
  }
  return map;
}
const titles = (r: ReturnType<typeof searchGlobal>, group?: string) => r.groups.filter((g) => !group || g.group === group).flatMap((g) => g.items.map((i) => i.title));

describe("global search: places", () => {
  test("1–3. exact city, city prefix, and accents either way", () => {
    const idx = index();
    expect(titles(searchGlobal(idx, "sul", "tijucas"), "places")).toEqual(["Tijucas", "Tijucas do Sul"]);
    expect(titles(searchGlobal(idx, "sul", "tij"), "places")).toEqual(["Tijucas", "Tijucas do Sul"]);
    expect(titles(searchGlobal(idx, "sul", "bage"), "places")).toEqual(["Bagé"]);
    expect(titles(searchGlobal(idx, "sul", "BAGÉ"), "places")).toEqual(["Bagé"]);
    const first = searchGlobal(idx, "sul", "tij").groups[0].items[0];
    expect(first).toMatchObject({ kind: "locality", subtitle: "Santa Catarina · Grande Florianópolis", href: "/sul/sc/tijucas", tag: "Cidade" });
  });

  test("an exact place outranks the designs that carry its name", () => {
    expect(searchGlobal(index(), "sul", "bagé").groups.map((g) => g.group)).toEqual(["places", "designs"]);
  });
});

describe("global search: the store's \"Estampas de cidade na busca\" switch", () => {
  test("off, the city designs are left out of the answer, in this region and the others; places stay and the total counts what is shown", () => {
    const idx = index();
    const on = searchGlobal(idx, "sul", "bagé");
    const off = searchGlobal(idx, "sul", "bagé", true);
    expect(off.groups.map((g) => g.group)).toEqual(["places"]);
    expect(titles(off, "places")).toEqual(titles(on, "places"));
    expect(off.total).toBe(on.groups.find((g) => g.group === "places")!.total);
    expect([...off.others].every((r) => r.kind !== "design")).toBe(true);
  });

  test("the panel switch: off keeps { designs: false } in the global document, on removes it; only the global scope; the publish screen says it", () => {
    const seed = buildSeedBundle({ metaPixelId: null, ga4MeasurementId: null });
    const global = structuredClone(seed.docs.global);
    const off = applyOp(global, { type: "set-search-designs", on: false }, { newId: () => "x" });
    expect(off.ok && off.doc.search).toEqual({ designs: false });
    expect(off.ok && validateScopeDoc(off.doc).ok).toBe(true);
    const on = off.ok ? applyOp(off.doc, { type: "set-search-designs", on: true }, { newId: () => "x" }) : null;
    expect(on?.ok && on.doc).toEqual(global);
    expect(applyOp(structuredClone(seed.docs.sul), { type: "set-search-designs", on: false }, { newId: () => "x" }).ok).toBe(false);
    expect(off.ok && diffDocs(global, off.doc).map((c) => c.text)).toEqual(["Estampas de cidade na busca: mostradas → escondidas"]);
    expect(off.ok && searchShowsDesigns({ ...seed, docs: { ...seed.docs, global: off.doc } })).toBe(false);
    expect(searchShowsDesigns(seed)).toBe(true);
    expect(validateSearch({ designs: true }, "global").ok).toBe(false);
  });
});

describe("global search: designs", () => {
  test("4–6. one result per place × family: the 10 pieces of one product_cluster_id are ONE row, priced from the lowest real piece", () => {
    const r = searchGlobal(index(), "sul", "bagé traço");
    // Choosing a design ends in INK: the row opens the family's real product (external, measured as GoToInk), never the storefront's design page.
    expect(r.groups.flatMap((g) => g.items)).toEqual([
      expect.objectContaining({ kind: "design", title: "Bagé · Traço", pieces: 10, minPrice: 89.9, href: bageTraco.storeProductUrl, external: true, inkProductId: bageTraco.inkProductId, subtitle: "10 peças disponíveis · a partir de R$ 89,90" }),
    ]);
    const all = searchGlobal(index(), "sul", "traço");
    expect(titles(all, "designs").filter((t) => t.startsWith("Bagé"))).toEqual(["Bagé · Traço"]);
  });

  test("pieces come only from the primary's own cluster; no cluster means just the classic piece (never grouped by name)", () => {
    expect(clusterPieces(garmentIndex, "use-sul", "c-bage-traco").types.size).toBe(10);
    expect(clusterPieces(garmentIndex, "use-sul", null).types.size).toBe(1);
    expect(clusterPieces(garmentIndex, "use-norte", "c-bage-traco").types.size).toBe(1); // another store's cluster never counts
  });

  test("a design without a verified purchase URL is not indexed", () => {
    const bad = { ...binding(BAGE.id, "legado", null), storeProductUrl: "https://evil.example/x" } as CityDesignBinding;
    const docs = buildGlobalDocs({ region: "sul", catalog: catalogOf({ [BAGE.id]: [entry(bad)] }), garmentIndex, collections: [], umaPencaKinds: [] });
    expect(docs.some((d) => d.kind === "design")).toBe(false);
  });

  test("the public result never carries matching fields or sales", () => {
    const item = searchGlobal(index(), "sul", "bagé traço").groups[0].items[0] as Record<string, unknown>;
    for (const k of ["names", "strong", "weak", "rank", "sales"]) expect(k in item).toBe(false);
  });
});

describe("global search: editorial", () => {
  test("7. a public INK collection with a verified page is found; an internal one never becomes a link", () => {
    const r = searchGlobal(index({ collections: [collection(1, "Inverno Gaucho", true), collection(2, "SUL - RS", false)] }), "sul", "inverno gaucho");
    expect(r.groups[0].items[0]).toMatchObject({ kind: "page", tag: "Coleção", external: true, href: "https://www.usesul.com.br/usesul/collections/inverno-gaucho" });
    expect(searchGlobal(index({ collections: [collection(2, "SUL - RS", false)] }), "sul", "sul rs").groups.find((g) => g.group === "editorial")).toBeUndefined();
  });

  test("a collection the Black calendar keeps sealed is not offered before its day, and is from it", () => {
    const store = REGIONS.sul.storeKey;
    const tile = { id: "w2", title: "Semana 2", dest: { kind: "collection-page" as const, store, collectionId: 7 }, opensAt: "2026-11-09" };
    const strip = { ...structuredClone(seed.docs.sul.home!.sections[1]), id: "custom-cp", template: "image-grid" as const, variant: "checkpoints" as const, active: true, tiles: [tile], sealCollections: true as const };
    const doc = { ...sulDoc([]), home: { sections: [...seed.docs.sul.home!.sections, strip] } } as ScopeDoc;
    const docsOn = (today: string) => buildGlobalDocs({ region: "sul", catalog: sulCatalog, garmentIndex, doc, collections: [collection(7, "Black Week 02", true)], umaPencaKinds: [], today });
    expect(docsOn("2026-11-08").some((d) => d.key === "col:7")).toBe(false);
    expect(docsOn("2026-11-09").some((d) => d.key === "col:7")).toBe(true);
  });

  test("8–9. a live hotpage is found; an archived one is not", () => {
    const idx = index({ pages: [page("dia-dos-pais", "Dia dos Pais"), page("dia-das-criancas", "Dia das Crianças", true)] });
    expect(searchGlobal(idx, "sul", "pais").groups[0].items[0]).toMatchObject({ title: "Dia dos Pais", href: "/sul/h/dia-dos-pais", tag: "Especial" });
    expect(searchGlobal(idx, "sul", "crianças").total).toBe(0);
  });

  test("the same theme as a home carousel and an INK collection is one result, the storefront one", () => {
    const docs = buildGlobalDocs({ region: "sul", catalog: sulCatalog, garmentIndex, doc: sulDoc([]), collections: [collection(1, "Da Nossa Terra", true)], carouselItems: () => 3, umaPencaKinds: [] });
    const terra = docs.filter((d) => d.title.toLowerCase() === "da nossa terra");
    expect(terra).toHaveLength(1);
    expect(terra[0].href).toMatch(/^\/sul#/);
  });

  test("a home carousel that renders nothing is not a result (no dead anchor)", () => {
    const docs = buildGlobalDocs({ region: "sul", catalog: sulCatalog, garmentIndex, doc: sulDoc([]), collections: [], carouselItems: () => 0, umaPencaKinds: [] });
    expect(docs.some((d) => d.key.startsWith("theme:"))).toBe(false);
  });
});

describe("global search: regions", () => {
  test("10. a region that is not launched is never searched", () => {
    const r = searchGlobal(index({ regions: ["sul"] }), "sul", "goiânia");
    expect(r.total).toBe(0);
    expect(r.others).toEqual([]);
  });

  test("11–12. the current region comes first; clearly relevant results of other regions come after, in their own block", () => {
    const fromSul = searchGlobal(index(), "sul", "traço");
    expect(fromSul.groups.flatMap((g) => g.items).every((i) => i.region === "sul")).toBe(true);
    expect(fromSul.others.map((i) => i.title)).toEqual(["Goiânia · Traço"]);
    const fromCo = searchGlobal(index(), "centro-oeste", "goiânia");
    expect(fromCo.groups[0].items[0]).toMatchObject({ title: "Goiânia", region: "centro-oeste" });
  });

  test("another region's place is shown from a name prefix on, but a merely partial match stays inside its own region", () => {
    expect(searchGlobal(index(), "sul", "goi").others.map((i) => i.title)).toContain("Goiânia");
    expect(searchGlobal(index(), "sul", "oian").others).toEqual([]); // substring only
  });
});

describe("global search: copy", () => {
  test("the trigger is generic; the DF region names its regions", () => {
    expect(placeSearchCopy("sul")).toMatchObject({ trigger: "Buscar", placeholder: "Busque uma cidade, estampa ou coleção…" });
    expect(placeSearchCopy("centro-oeste").placeholder).toBe("Busque uma cidade, região ou estampa…");
  });
});

describe("global search: empty input", () => {
  test("blank or punctuation-only queries return nothing", () => {
    for (const q of ["", "   ", "—"]) expect(searchGlobal(index(), "sul", q).total).toBe(0);
    const docs: GlobalDoc[] = [];
    expect(searchGlobal(new Map([["sul", prepareGlobalDocs(docs)]]), "sul", "tij").total).toBe(0);
  });
});

describe("global search: missing sources", () => {
  test("17. with no snapshot at all (empty volume), the index builds empty and a search answers nothing, without throwing", async () => {
    const { mkdtempSync, rmSync } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const path = await import("node:path");
    const dir = mkdtempSync(path.join(tmpdir(), "global-search-"));
    const env = process.env;
    process.env = { ...env, CATALOG_SNAPSHOT_DIR: dir };
    try {
      const { globalSearchIndex } = await import("@/lib/search/global-index");
      const built = globalSearchIndex();
      expect(built.stats.documents).toBe(0);
      expect(searchGlobal(built.byRegion, "sul", "tijucas")).toMatchObject({ total: 0, groups: [], others: [] });
    } finally {
      process.env = env;
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("global search: merchandise designs", () => {
  const merch = (id: string, name: string, cluster: string | null, price = 99, sales = 1) =>
    ({ inkProductId: id, commerceStoreKey: "use-sul", regionSlug: "sul", name, slug: `m-${id}`, storeProductUrl: `https://www.usesul.com.br/usesul/product/m-${id}`, imageUrl: `https://gcp-images.majestic.ink.rsvcloud.com/images/product_v2/m${id}.jpg`, price, totalSalesCount: sales, syncedAt: "x", ...(cluster ? { productClusterId: cluster } : {}) }) as const;
  const products = [
    merch("1", "Made in Santa Catarina", "c1", 99),
    merch("2", "Mate Bom Demais", "c2", 99, 5),
    merch("3", "Mate Bom Demais - Menina", "c2", 89),
    merch("4", "Paranaense | Essência", null),
    merch("5", "Catarinense | Essência", null),
  ];
  const idx = () => new Map([["sul" as RegionSlug, prepareGlobalDocs([...buildGlobalDocs({ region: "sul", catalog: { ...catalogOf({}), merch: () => products } as unknown as Catalog, garmentIndex, collections: [], umaPencaKinds: [] })])]]);

  test("the pieces of one product_cluster_id are ONE result, titled by the base piece, every piece's name still searchable", () => {
    const r = searchGlobal(idx(), "sul", "mate bom demais");
    // Choosing a design ends in INK: the row opens the family's real product (external, measured as GoToInk), never the storefront's design page.
    expect(r.groups.flatMap((g) => g.items)).toEqual([
      expect.objectContaining({ kind: "design", title: "Mate Bom Demais", pieces: 2, minPrice: 89, external: true, inkProductId: "2", href: "https://www.usesul.com.br/usesul/product/m-2" }),
    ]);
    expect(searchGlobal(idx(), "sul", "menina").groups[0].items[0].title).toBe("Mate Bom Demais");
  });

  test("with the city designs switched off, the other designs stay (with their thumbnail); one with a piece in \"Seu Lugar\" goes", () => {
    const cityCollection = cityCollectionIds([{ ...collection(1, "Seu Lugar", true), matchedCount: 1, allMemberIds: ["3"] } as CollectionRecord, { ...collection(2, "Natal", true), matchedCount: 1, allMemberIds: ["4"] } as CollectionRecord]);
    expect([...cityCollection]).toEqual(["3"]);
    const docs = buildGlobalDocs({ region: "sul", catalog: { ...sulCatalog, merch: () => products } as unknown as Catalog, garmentIndex, collections: [], umaPencaKinds: [], cityCollection });
    const off = new Map([["sul" as RegionSlug, prepareGlobalDocs(docs)]]);
    expect(searchGlobal(off, "sul", "essência", true).groups.flatMap((g) => g.items)).toEqual(
      expect.arrayContaining([expect.objectContaining({ kind: "design", title: "Paranaense | Essência", image: "https://gcp-images.majestic.ink.rsvcloud.com/images/product_v2/m4.jpg" })]),
    );
    expect(titles(searchGlobal(off, "sul", "mate bom demais", true))).toEqual([]); // its "Menina" piece is in Seu Lugar
    expect(titles(searchGlobal(off, "sul", "mate bom demais"))).toEqual(["Mate Bom Demais"]);
    expect(titles(searchGlobal(off, "sul", "bagé", true), "designs")).toEqual([]);
    expect(searchGlobal(off, "sul", "essência", true).groups[0].items.every((i) => !("cityCollection" in i))).toBe(true);
    // Not synced, or only a truncated slice: no merchandise design is taken for a city one.
    expect(cityCollectionIds([{ ...collection(1, "Seu Lugar", true), memberIds: ["3"] } as CollectionRecord]).size).toBe(0);
  });

  test("without a cluster each product is its own result (never grouped by name); 'essência' and 'made in' are found in the region itself", () => {
    expect(titles(searchGlobal(idx(), "sul", "essência"), "designs").sort()).toEqual(["Catarinense | Essência", "Paranaense | Essência"]);
    expect(titles(searchGlobal(idx(), "sul", "made in"), "designs")).toEqual(["Made in Santa Catarina"]);
  });
});

describe("global search: the city's caneca (Uma Penca)", () => {
  const caneca = (id: string, title: string, uf: string, price = 72.9): UmaPencaArticle => ({
    id, kind: "caneca", title, description: "", url: `https://artigos.useorigens.com.br/caneca/${id}.html`, imageUrl: `https://umapenca.imgix.net/${id}/a.jpg`,
    additionalImageUrls: [], price, salePrice: null, color: null, region: "sul", uf,
  });
  const idx = (hideCityDesigns = false) => {
    const docs = buildGlobalDocs({
      region: "sul", catalog: sulCatalog, garmentIndex, doc: sulDoc([]), collections: [], umaPencaKinds: ["caneca"],
      umaPencaCityArticles: [caneca("1", "Caneca Lá de Bagé | RS", "RS"), caneca("2", "Caneca Lá de Tijucas", "SC")],
    });
    return { search: (q: string) => searchGlobal(new Map([["sul", prepareGlobalDocs(docs)]]), "sul", q, hideCityDesigns) };
  };

  test("one more design of the city: typing the city finds it, after its first designs, opening the Uma Penca page; the subtitle says it is a separate purchase", () => {
    const r = idx().search("bagé");
    expect(r.groups.map((g) => g.group)).toEqual(["places", "designs"]);
    expect(titles(r, "designs")).toEqual(["Bagé · Caneca", "Bagé · Traço"]);
    expect(titles(idx().search("tijucas"), "designs")).toEqual(["Tijucas · Ponto de Origem", "Tijucas do Sul · Ponto de Origem", "Tijucas · Caneca", "Tijucas · Traço"]);
    expect(r.groups[1].items[0]).toMatchObject({
      href: "https://artigos.useorigens.com.br/caneca/1.html", external: true, tag: "Caneca", umaPenca: { id: "1", kind: "caneca" },
      subtitle: expect.stringMatching(/^R\$\s72,90 · compra à parte, na Uma Penca$/),
    });
    expect(r.groups[1].items[0]).not.toHaveProperty("inkProductId");
  });

  test("the \"Estampas de cidade na busca\" switch hides the city's shirts, never its caneca; \"caneca\" + city finds it", () => {
    expect(titles(idx(true).search("bagé"), "designs")).toEqual(["Bagé · Caneca"]);
    expect(titles(idx().search("caneca tijucas"), "designs")).toEqual(["Tijucas · Caneca"]);
    expect(titles(idx().search("caneca bage"), "designs")).toEqual(["Bagé · Caneca"]);
  });
});

describe("global search: personalization models", () => {
  const T = "1793300715844-02b539b5-caf7-4e18-b9cf-0a245d34827c";
  const media = { "img-ok": { src: "/m/ok.webp", width: 800, height: 800 } } as unknown as PublishedBundle["media"];
  const model = (over: Partial<Customizer>): Customizer => ({
    id: "cz", slug: "x", name: "X", source: { store: "use-sul", collectionId: 1 }, fields: [], previewMode: "mockupWithTextSummary", active: true, version: 1,
    pageMockup: { assetId: "img-ok", alt: "", decorative: false }, ...over,
  });
  const docs = (customizers: Customizer[], withMedia = true) =>
    buildGlobalDocs({ region: "sul", catalog: sulCatalog, garmentIndex, doc: { ...sulDoc([]), customizers }, collections: [], umaPencaKinds: [], ...(withMedia ? { media } : {}) });
  const keys = (list: GlobalDoc[]) => list.filter((d) => d.key.startsWith("cz")).map((d) => d.key);

  test("finds the shirt models the personalization page lists, with or without the art editor, and the caneca, which has its own page", () => {
    const list = docs([
      model({ id: "natal", name: "Natal em família", studioArts: [{ label: "A", versions: [{ templateId: T }] }] }),
      model({ id: "bairro", name: "Seu bairro" }), // a plain request
      model({ id: "caneca", name: "Canecas", source: { kind: "umapenca", articleKind: "caneca" } as Customizer["source"] }),
    ]);
    expect(keys(list)).toEqual(["cz-hub", "cz:natal", "cz:bairro", "cz:caneca"]);
    expect(list.find((d) => d.key === "cz:bairro")).toMatchObject({ title: "Seu bairro", href: "/sul/personalizar/x", tag: "Personalize" });
  });

  test("a model personalised at INK is a result that opens the INK product, flagged external so the search follows the link with the campaign", () => {
    const ink = "https://loja.useorigens.com.br/useorigens/product/natal-em-familia-universitario";
    const list = docs([model({ id: "uni", name: "Natal em família Universitário", inkUrl: ink }), model({ id: "bairro", name: "Seu bairro" })]);
    expect(list.find((d) => d.key === "cz:uni")).toMatchObject({ href: ink, external: true, tag: "Personalize" });
    expect(list.find((d) => d.key === "cz:bairro")).not.toHaveProperty("external");
  });

  test("never offers a model the page would leave out (off, or an image missing from the bundle)", () => {
    const list = docs([
      model({ id: "off", active: false }),
      model({ id: "lost", pageMockup: { assetId: "gone", alt: "", decorative: false } }),
      model({ id: "fine" }),
    ]);
    expect(keys(list)).toEqual(["cz:fine"]);
  });
});

describe("global search: the pages of the Uma Penca kinds", () => {
  const docs = (kinds: ("caneca" | "ecobag")[]) => new Map([["sul" as RegionSlug, prepareGlobalDocs(buildGlobalDocs({ region: "sul", catalog: sulCatalog, garmentIndex, doc: sulDoc([]), collections: [], umaPencaKinds: kinds }))]]);

  test("each kind the region has is a page of its own (/sul/canecas, /sul/ecobags); typing either word, or the old name, finds them", () => {
    const idx = docs(["caneca", "ecobag"]);
    expect(searchGlobal(idx, "sul", "ecobag").groups.flatMap((g) => g.items).filter((i) => i.kind === "page")).toMatchObject([{ title: "Ecobags", href: "/sul/ecobags", tag: "Página" }]);
    expect(searchGlobal(idx, "sul", "canecas").groups.flatMap((g) => g.items).filter((i) => i.kind === "page").map((i) => i.href)).toEqual(["/sul/canecas"]);
    expect(searchGlobal(idx, "sul", "outros artigos").groups.flatMap((g) => g.items).filter((i) => i.kind === "page").map((i) => i.href).sort()).toEqual(["/sul/canecas", "/sul/ecobags"]);
  });

  test("a kind the region does not have is not a result: no link to a 404", () => {
    expect(searchGlobal(docs(["caneca"]), "sul", "ecobag").groups.flatMap((g) => g.items).filter((i) => i.href === "/sul/ecobags")).toEqual([]);
    expect(searchGlobal(docs([]), "sul", "caneca").groups.flatMap((g) => g.items).filter((i) => i.kind === "page")).toEqual([]);
  });
});

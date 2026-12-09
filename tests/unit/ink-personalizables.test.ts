import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { personalizationCards } from "@/lib/customization/hub";
import {
  CREATED_SINCE, PERSONALIZABLES_FILE, INK_IMAGE_URL, httpGetJson, inkCatalog, TTL_MS, inkSlugOf, listedOf, personalizableOf, readPersonalizables, refreshInBackground, refreshPersonalizables,
  resetPersonalizablesForTests, wantedSlugsOf, writePersonalizables, type PersonalizablesFile, type RefreshDeps,
} from "@/lib/customization/ink-personalizables";
import type { Customizer, PublishedBundle, ScopeDoc } from "@/lib/site-config/schema";

const BASE = "https://api.test";
const URL_UNI = "https://loja.useorigens.com.br/useorigens/product/natal-em-familia-universitario";
const URL_CEIA = "https://loja.useorigens.com.br/useorigens/product/natal-em-familia-eu-vim-pela-ceia";
const raw = (id: number, slug: string, price: string, promo: string | null = null) => ({ id, slug, name: slug, price, promotional_price: promo, visible_in_store: false });

const deps = (answer: (url: string) => unknown, at = "2026-12-09T12:00:00.000Z") => {
  const calls: string[] = [];
  const d: RefreshDeps = { base: BASE, now: () => new Date(at), pause: async () => undefined, getJson: async (url) => { calls.push(url); return answer(url); } };
  return { d, calls };
};

describe("INK's answer for a personalisation product", () => {
  test("keeps the price as the site writes it and a promotion only when it is lower", () => {
    expect(personalizableOf(raw(1, "a", "124.9", "99.9"))).toEqual({ slug: "a", item: { id: "1", price: "124.90", promotionalPrice: "99.90" } });
    expect(personalizableOf(raw(1, "a", "124.9", null))?.item.promotionalPrice).toBeNull();
    expect(personalizableOf(raw(1, "a", "124.9", "124.9"))?.item.promotionalPrice).toBeNull();
    expect(personalizableOf(raw(1, "a", "124.9", "0"))?.item.promotionalPrice).toBeNull();
  });
  test("a product without a usable price, id or slug is nothing", () => {
    expect(personalizableOf(raw(1, "a", "0"))).toBeNull();
    expect(personalizableOf({ id: 1, slug: "a", price: null })).toBeNull();
    expect(personalizableOf({ price: "10", slug: "a" })).toBeNull();
    expect(personalizableOf(raw(1, "Not A Slug", "10"))).toBeNull();
    expect(personalizableOf(null)).toBeNull();
  });
  test("the slug is the last piece of the product address", () => {
    expect(inkSlugOf(URL_UNI)).toBe("natal-em-familia-universitario");
    expect(inkSlugOf("https://loja.useorigens.com.br/useorigens")).toBeNull();
  });
});

describe("refreshing the file", () => {
  test("a product not seen yet is found among the products created since the feature opened, and the paging stops once all are found", async () => {
    const { d, calls } = deps(() => ({ products: [raw(2, "outro", "10"), raw(7, "natal-em-familia-universitario", "124.9", "99.9")], total_pages: 3 }));
    const file = await refreshPersonalizables(["natal-em-familia-universitario"], null, d);
    expect(file).toEqual({ version: 1, fetchedAt: "2026-12-09T12:00:00.000Z", items: { "natal-em-familia-universitario": { id: "7", price: "124.90", promotionalPrice: "99.90" } } });
    expect(calls).toEqual([`${BASE}/v1/stores/products?begin_date=${CREATED_SINCE}&per_page=100&page=1`]);
  });

  test("a known product is read by its id (one request each), so a promotion that started or ended shows up", async () => {
    const before: PersonalizablesFile = { version: 1, fetchedAt: "2026-12-08T00:00:00.000Z", items: { a: { id: "5", price: "124.90", promotionalPrice: "99.90" } } };
    const { d, calls } = deps(() => ({ product: raw(5, "a", "124.9", null) }));
    const file = await refreshPersonalizables(["a"], before, d);
    expect(file.items.a).toEqual({ id: "5", price: "124.90", promotionalPrice: null });
    expect(calls).toEqual([`${BASE}/v1/stores/products/5`]);
  });

  test("a read that fails keeps the previous price; a product no longer wanted is dropped; an INK that does not answer at all is an error", async () => {
    const before: PersonalizablesFile = { version: 1, fetchedAt: "x", items: { a: { id: "5", price: "124.90", promotionalPrice: null }, gone: { id: "6", price: "1.00", promotionalPrice: null } } };
    const flaky = deps(() => { throw new Error("boom"); });
    await expect(refreshPersonalizables(["a"], before, flaky.d)).rejects.toThrow("INK did not answer");
    const half = deps((url) => { if (url.endsWith("/5")) throw new Error("boom"); return { products: [raw(8, "b", "50")], total_pages: 1 }; });
    const file = await refreshPersonalizables(["a", "b"], before, half.d);
    expect(file.items).toEqual({ a: before.items.a, b: { id: "8", price: "50.00", promotionalPrice: null } });
  });

  test("a product INK never lists stays out of the file, after a bounded number of pages", async () => {
    const { d, calls } = deps(() => ({ products: Array.from({ length: 100 }, (_, i) => raw(i + 1, `x${i}`, "10")), total_pages: 999 }));
    const file = await refreshPersonalizables(["nunca-existiu"], null, d);
    expect(file.items).toEqual({});
    expect(calls).toHaveLength(10);
  });
});

describe("the file, the lookup and the background refresh", () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(path.join(tmpdir(), "personalizaveis-")); resetPersonalizablesForTests(); });
  afterEach(() => { rmSync(dir, { recursive: true, force: true }); vi.unstubAllEnvs(); });

  const model = (over: Partial<Customizer>): Customizer => ({
    id: "cz", slug: "x", name: "X", source: { store: "use-sul", collectionId: 1 }, fields: [], previewMode: "mockupWithTextSummary", active: true, version: 1,
    pageMockup: { assetId: "img", alt: "", decorative: false }, ...over,
  });
  const media = { img: { src: "/m/x.webp", width: 800, height: 800 } } as unknown as PublishedBundle["media"];
  const doc = (customizers: Customizer[]) => ({ scope: "sul", customizers }) as unknown as ScopeDoc;
  const seed = (items: PersonalizablesFile["items"], fetchedAt = "2026-12-09T11:00:00.000Z") => writePersonalizables({ version: 1, fetchedAt, items }, dir);

  test("a missing or broken file reads as nothing", () => {
    expect(readPersonalizables(dir)).toBeNull();
    writeFileSync(path.join(dir, PERSONALIZABLES_FILE), "{ not json");
    expect(readPersonalizables(dir)).toBeNull();
  });

  test("the card of a model at INK shows INK's price with the promotion struck out; the model's own price only stands in until INK answers", () => {
    const d = doc([model({ id: "uni", slug: "uni", inkUrl: URL_UNI, price: "129.90" }), model({ id: "ceia", slug: "ceia", inkUrl: URL_CEIA, price: "129.90" }), model({ id: "bairro", slug: "bairro", price: "129.90" })]);
    seed({ "natal-em-familia-universitario": { id: "7", price: "124.90", promotionalPrice: "99.90" } });
    vi.stubEnv("NEXT_PHASE", "phase-production-build"); // no background refresh in this test
    const cards = personalizationCards(d, media, "sul", new Date(), inkCatalog([d], { dir }));
    expect(cards.find((c) => c.id === "uni")).toMatchObject({ price: "R$ 99,90", fullPrice: "R$ 124,90" });
    expect(cards.find((c) => c.id === "ceia")).toMatchObject({ price: "R$ 129,90" }); // INK has not answered for it yet
    expect(cards.find((c) => c.id === "ceia")).not.toHaveProperty("fullPrice");
    expect(cards.find((c) => c.id === "bairro")).toMatchObject({ price: "R$ 129,90" }); // not at INK: untouched
  });

  test("a model at INK needs no picture of its own: its card takes INK's photo once INK has answered, and is never a broken card before", () => {
    const IMG = "https://gcp-images.majestic.ink.rsvcloud.com/images/product_v2/main_image/87b11857ce8ff073f5fd19e34f4c18f4.jpg";
    const semFoto = (over: Partial<Customizer>) => model({ pageMockup: undefined, ...over });
    const d = doc([semFoto({ id: "lendas", slug: "lendas", name: "Lendas", inkUrl: URL_UNI }), semFoto({ id: "ceia", slug: "ceia", name: "Ceia", inkUrl: URL_CEIA }), semFoto({ id: "plain", slug: "plain", name: "Sem nada" })]);
    vi.stubEnv("NEXT_PHASE", "phase-production-build");
    seed({ "natal-em-familia-universitario": { id: "7", price: "124.90", promotionalPrice: "99.90", imageUrl: IMG } });
    const cards = personalizationCards(d, media, "sul", new Date(), inkCatalog([d], { dir }));
    expect(cards.map((c) => c.id)).toEqual(["lendas"]); // "ceia": INK has not answered yet; "plain": no picture anywhere
    expect(cards[0]).toMatchObject({ href: URL_UNI, title: "Lendas", price: "R$ 99,90", fullPrice: "R$ 124,90", image: { src: IMG, width: 800, height: 820, alt: "Lendas" } });
    expect(personalizationCards(d, media, "sul")).toEqual([]); // no INK lookup at all (the search index, a test): nothing to show
    // a model with a picture of its own keeps it
    const own = doc([model({ id: "own", inkUrl: URL_UNI })]);
    expect(personalizationCards(own, media, "sul", new Date(), inkCatalog([own], { dir }))[0].image.src).toBe("/m/x.webp");
  });

  test("only INK's own product pictures are taken", () => {
    expect(INK_IMAGE_URL.test("https://gcp-images.majestic.ink.rsvcloud.com/images/product_v2/main_image/abc.jpg")).toBe(true);
    for (const bad of ["http://gcp-images.majestic.ink.rsvcloud.com/images/product_v2/main_image/abc.jpg", "https://evil.example/images/product_v2/main_image/abc.jpg", "https://gcp-images.majestic.ink.rsvcloud.com/images/review_image/abc.jpg", "https://gcp-images.majestic.ink.rsvcloud.com/images/product_v2/../../x"]) expect(INK_IMAGE_URL.test(bad), bad).toBe(false);
    expect(personalizableOf({ ...raw(1, "a", "10"), main_image_url: "https://evil.example/x.jpg" })?.item).not.toHaveProperty("imageUrl");
  });

  test("a model that is off, or has no INK address, asks INK for nothing", () => {
    const calls: string[] = [];
    const { d } = deps((url) => { calls.push(url); return { products: [], total_pages: 1 }; });
    refreshInBackground([], { dir, deps: d });
    expect(calls).toEqual([]);
    vi.stubEnv("NEXT_PHASE", "phase-production-build");
    expect(inkCatalog([doc([model({ active: false, inkUrl: URL_UNI }), model({ id: "b" })])], { dir }).card(URL_UNI)).toBeNull();
  });

  test("a stale or incomplete file starts ONE refresh in the background, and the result lands in the file; a fresh one starts none", async () => {
    const slug = "natal-em-familia-universitario";
    const { d, calls } = deps(() => ({ products: [raw(7, slug, "124.9", "99.9")], total_pages: 1 }));
    const at = Date.parse("2026-12-09T12:00:00.000Z");
    refreshInBackground([slug], { dir, deps: d, nowMs: at });
    refreshInBackground([slug], { dir, deps: d, nowMs: at }); // already running: no second one
    await vi.waitFor(() => expect(readPersonalizables(dir)?.items[slug]).toEqual({ id: "7", price: "124.90", promotionalPrice: "99.90" }));
    expect(calls).toHaveLength(1);

    refreshInBackground([slug], { dir, deps: d, nowMs: at + 60_000 }); // fresh and complete
    await new Promise((r) => setTimeout(r, 20));
    expect(calls).toHaveLength(1);

    refreshInBackground([slug], { dir, deps: d, nowMs: at + TTL_MS + 60_000 }); // stale: by id this time
    await vi.waitFor(() => expect(calls).toHaveLength(2));
    expect(calls[1]).toBe(`${BASE}/v1/stores/products/7`);
  });

  test("a product INK never lists (a typo in the address) does not start a new scan on every render: the refresh waits too", async () => {
    const slug = "natal-em-familia-universtiario";
    const { d, calls } = deps(() => ({ products: [raw(2, "outro", "10")], total_pages: 1 }));
    const at = Date.parse("2026-12-09T12:00:00.000Z");
    refreshInBackground([slug], { dir, deps: d, nowMs: at });
    await vi.waitFor(() => expect(readPersonalizables(dir)).not.toBeNull()); // answered, but without the product
    expect(readPersonalizables(dir)?.items).toEqual({});
    await new Promise((r) => setTimeout(r, 20));
    expect(calls).toHaveLength(1);
    for (const minutes of [1, 5, 14]) refreshInBackground([slug], { dir, deps: d, nowMs: at + minutes * 60_000 });
    await new Promise((r) => setTimeout(r, 20));
    expect(calls).toHaveLength(1); // the same render storm, a minute apart: nothing asked of INK
    refreshInBackground([slug], { dir, deps: d, nowMs: at + 16 * 60_000 });
    await vi.waitFor(() => expect(calls).toHaveLength(2));
  });

  test("every region asks for the same set, so a region never drops the products of another", () => {
    const sul = doc([model({ id: "uni", inkUrl: URL_UNI }), model({ id: "off", active: false, inkUrl: "https://loja.useorigens.com.br/useorigens/product/desligado" })]);
    const norte = doc([model({ id: "ceia", inkUrl: URL_CEIA }), model({ id: "uni2", inkUrl: URL_UNI }), model({ id: "caneca" })]);
    expect(wantedSlugsOf([sul, norte, undefined])).toEqual(["natal-em-familia-universitario", "natal-em-familia-eu-vim-pela-ceia"]);
    expect(wantedSlugsOf([doc([model({ active: false, inkUrl: URL_UNI })])])).toEqual([]);

    seed({ "natal-em-familia-universitario": { id: "7", price: "124.90", promotionalPrice: "99.90" }, "natal-em-familia-eu-vim-pela-ceia": { id: "8", price: "124.90", promotionalPrice: null } });
    vi.stubEnv("NEXT_PHASE", "phase-production-build"); // no background refresh in this test
    const { card } = inkCatalog([sul, norte], { dir });
    expect(card(URL_UNI)?.price).toEqual({ price: "124.90", promotionalPrice: "99.90" });
    expect(card(URL_CEIA)?.price).toEqual({ price: "124.90", promotionalPrice: null });
    expect(card("https://loja.useorigens.com.br/useorigens/product/desconhecido")).toBeNull();
  });

  test("after INK fails the refresh waits before trying again", async () => {
    const calls: string[] = [];
    const { d } = deps((url) => { calls.push(url); throw new Error("down"); });
    const at = Date.parse("2026-12-09T12:00:00.000Z");
    refreshInBackground(["a"], { dir, deps: d, nowMs: at });
    await vi.waitFor(() => expect(calls).toHaveLength(1));
    await new Promise((r) => setTimeout(r, 20));
    refreshInBackground(["a"], { dir, deps: d, nowMs: at + 60_000 });
    await new Promise((r) => setTimeout(r, 20));
    expect(calls).toHaveLength(1);
    refreshInBackground(["a"], { dir, deps: d, nowMs: at + 16 * 60_000 });
    await vi.waitFor(() => expect(calls).toHaveLength(2));
  });
});

describe("the INK category of the personalisation products", () => {
  let dir: string;
  beforeEach(() => { dir = mkdtempSync(path.join(tmpdir(), "categoria-")); resetPersonalizablesForTests(); });
  afterEach(() => { rmSync(dir, { recursive: true, force: true }); vi.unstubAllEnvs(); });
  const model = (over: Partial<Customizer>): Customizer => ({
    id: "cz", slug: "x", name: "X", source: { store: "use-sul", collectionId: 1 }, fields: [], previewMode: "mockupWithTextSummary", active: true, version: 1,
    pageMockup: { assetId: "img", alt: "", decorative: false }, ...over,
  });
  const media = { img: { src: "/m/x.webp", width: 800, height: 800 } } as unknown as PublishedBundle["media"];
  const doc = (customizers: Customizer[]) => ({ scope: "sul", customizers }) as unknown as ScopeDoc;
  const IMG = (n: string) => `https://gcp-images.majestic.ink.rsvcloud.com/images/product_v2/main_image/${n}.jpg`;
  const prod = (id: number, slug: string, name: string, over: Record<string, unknown> = {}) => ({
    id, slug, name, price: "124.9", promotional_price: "99.9", status: "published", main_image_url: IMG(slug.slice(0, 8)), store_product_url: `https://loja.useorigens.com.br/useorigens/product/${slug}`, ...over,
  });
  const CATEGORIES = [
    { id: 140836, name: "Personalizados", slug: "personalizados", product_ids: [1, 2, 3] },
    { id: 777, name: "Personalizáveis", slug: "personalizaveis", product_ids: [5404943, 5404512, 5404272, 5404999, 5404998] },
  ];
  const PRODUCTS: Record<string, unknown> = {
    "5404943": prod(5404943, "lendas-1365725d-48bb-4bf5-91a8-05ba17371550", "Lendas", { status: "not_published" }), // not published yet: never listed
    "5404512": prod(5404512, "natal-em-familia-universitario", "Natal em família Universitário"),
    "5404272": prod(5404272, "natal-em-familia-infantil", "Natal em família Infantil"),
    "5404999": prod(5404999, "placa-da-sua-cidade", "Placa da sua cidade", { main_image_url: "https://evil.example/x.jpg" }), // no usable picture: listed, but the page skips it
    "5404998": prod(5404998, "sem-preco", "Sem preço", { price: null }), // no price: not listed
  };
  const answer = (url: string): unknown => {
    if (url.includes("/v1/stores/collections?")) return { collections: CATEGORIES, page: 1, total_pages: 1 };
    const one = /\/v1\/stores\/collections\/(\d+)$/.exec(url);
    if (one) return { collection: CATEGORIES.find((c) => String(c.id) === one[1]) };
    const p = /\/v1\/stores\/products\/(\d+)$/.exec(url);
    if (p) return { product: PRODUCTS[p[1]!] };
    throw new Error(`unexpected ${url}`);
  };

  test("a product is only listed when it is published, with a name, a store address and a price", () => {
    expect(listedOf(PRODUCTS["5404512"])).toEqual({ slug: "natal-em-familia-universitario", id: "5404512", name: "Natal em família Universitário", url: "https://loja.useorigens.com.br/useorigens/product/natal-em-familia-universitario", price: "124.90", promotionalPrice: "99.90", imageUrl: IMG("natal-em") });
    expect(listedOf(PRODUCTS["5404943"])).toBeNull(); // not_published
    expect(listedOf(PRODUCTS["5404998"])).toBeNull(); // no price
    expect(listedOf({ ...prod(1, "a", "A"), store_product_url: "https://www.usesul.com.br/usesul/product/a" })).toBeNull(); // another store
    expect(listedOf({ ...prod(1, "a", "A"), store_product_url: "https://loja.useorigens.com.br/useorigens/product/outro" })).toBeNull(); // the address does not match the slug
    expect(listedOf({ ...prod(1, "a", "A"), store_product_url: "https://loja.useorigens.com.br/useorigens/product/a/?utm=1" })?.url).toBe("https://loja.useorigens.com.br/useorigens/product/a");
  });

  test("the category is found by its name (accents and case do not matter), its published products are listed by name, and the id is kept for the next time", async () => {
    const first = deps(answer);
    const file = await refreshPersonalizables([], null, { ...first.d, category: "Personalizaveis" });
    expect(file.categoryId).toBe("777");
    expect(file.list?.map((x) => x.name)).toEqual(["Natal em família Infantil", "Natal em família Universitário", "Placa da sua cidade"]);
    expect(file.items["natal-em-familia-infantil"]).toEqual({ id: "5404272", price: "124.90", promotionalPrice: "99.90", imageUrl: IMG("natal-em") });
    expect(file.items["lendas-1365725d-48bb-4bf5-91a8-05ba17371550"]).toBeUndefined();
    expect(first.calls[0]).toBe(`${BASE}/v1/stores/collections?per_page=50&page=1`);

    const second = deps(answer);
    const again = await refreshPersonalizables([], file, { ...second.d, category: "personalizaveis" });
    expect(second.calls[0]).toBe(`${BASE}/v1/stores/collections/777`); // by id: no scan of the categories
    expect(again.list).toHaveLength(3);
  });

  test("a category given by NUMBER is one small GET: no scan of the store's categories", async () => {
    const byNumber = deps(answer);
    const file = await refreshPersonalizables([], null, { ...byNumber.d, category: "777" });
    expect(byNumber.calls[0]).toBe(`${BASE}/v1/stores/collections/777`);
    expect(byNumber.calls.some((u) => u.includes("/v1/stores/collections?"))).toBe(false);
    expect(file.categoryId).toBe("777");
    expect(file.list).toHaveLength(3);
    // a number that is no category of the store falls back to the scan, which finds nothing: an empty list, not an error
    const wrong = deps((url) => { if (/collections\/\d+$/.test(url)) throw new Error("404"); return answer(url); });
    const none = await refreshPersonalizables([], null, { ...wrong.d, category: "999" });
    expect(none.list).toEqual([]);
  });

  test("a category that does not exist yet is an empty list; the refresh tries again in 15 minutes, not in 3 hours", async () => {
    const none = deps(() => ({ collections: [CATEGORIES[0]], page: 1, total_pages: 1 }));
    const file = await refreshPersonalizables([], null, { ...none.d, category: "Personalizáveis do futuro" });
    expect(file.list).toEqual([]);
    expect(file.categoryId).toBeUndefined();

    const at = Date.parse("2026-12-09T12:00:00.000Z");
    const bg = { ...none.d, category: "Personalizáveis do futuro" };
    refreshInBackground([], { dir, deps: bg, nowMs: at });
    await vi.waitFor(() => expect(readPersonalizables(dir)).not.toBeNull());
    const asked = none.calls.length;
    for (const minutes of [1, 5, 14]) refreshInBackground([], { dir, deps: bg, nowMs: at + minutes * 60_000 });
    await new Promise((r) => setTimeout(r, 20));
    expect(none.calls.length).toBe(asked); // the file is "recent" but incomplete: still no scan on every render
    refreshInBackground([], { dir, deps: bg, nowMs: at + 16 * 60_000 });
    await vi.waitFor(() => expect(none.calls.length).toBeGreaterThan(asked));
  });

  test("a product that fails keeps what was known; INK down for the whole category is an error (the old file stays)", async () => {
    const before: PersonalizablesFile = { version: 1, fetchedAt: "x", items: {}, categoryId: "777", list: [listedOf(PRODUCTS["5404512"])!] };
    const flaky = deps((url) => { if (url.endsWith("/5404512")) throw new Error("boom"); return answer(url); });
    const file = await refreshPersonalizables([], before, { ...flaky.d, category: "personalizaveis" });
    expect(file.list?.some((x) => x.id === "5404512")).toBe(true);
    const down = deps(() => { throw new Error("down"); });
    await expect(refreshPersonalizables([], before, { ...down.d, category: "personalizaveis" })).rejects.toThrow("INK did not answer");
  });

  test("the personalisation page lists the category on its own, first; a model that names a product takes its place, and a switched-off one hides it", () => {
    // the file keeps them by name
    const listed = [PRODUCTS["5404272"], PRODUCTS["5404512"], PRODUCTS["5404999"]].map((r) => listedOf(r)).filter((x): x is NonNullable<typeof x> => x !== null);
    const source = { card: () => null, listed };
    const d = doc([model({ id: "bairro", slug: "bairro", name: "Seu bairro", price: "129.90" })]);
    const cards = personalizationCards(d, media, "sul", new Date(), source);
    // "Placa" has no usable picture at INK: skipped; the other two come first, with INK's own name, price and picture
    expect(cards.map((c) => c.id)).toEqual(["ink:natal-em-familia-infantil", "ink:natal-em-familia-universitario", "bairro"]);
    expect(cards[0]).toMatchObject({ href: "https://loja.useorigens.com.br/useorigens/product/natal-em-familia-infantil", title: "Natal em família Infantil", cta: "Personalizar", price: "R$ 99,90", fullPrice: "R$ 124,90", image: { src: IMG("natal-em"), width: 800, height: 820 } });

    // a model that names the product takes the place (its title, its words): the product is not listed twice; a switched-off one hides it
    const named = doc([model({ id: "uni", slug: "uni", name: "Natal Universitário", inkUrl: URL_UNI }), model({ id: "inf", slug: "inf", name: "Infantil", active: false, inkUrl: "https://loja.useorigens.com.br/useorigens/product/natal-em-familia-infantil" })]);
    expect(personalizationCards(named, media, "sul", new Date(), source).map((c) => c.id)).toEqual(["uni"]);
    expect(personalizationCards(d, media, "norte", new Date(), source)).toEqual([]); // another region's page: not this document
    expect(personalizationCards(d, media, "sul", new Date(), { card: () => null, listed: [] }).map((c) => c.id)).toEqual(["bairro"]); // INK has not answered: nothing invented
  });
});

describe("the personalisation page's cache", () => {
  test("is short, so the list INK sends AFTER the first render shows up in minutes, not hours", () => {
    const source = readFileSync(path.join(process.cwd(), "src/app/[region]/personalizar/page.tsx"), "utf8");
    const seconds = Number(/export const revalidate = (\d+);/.exec(source)?.[1]);
    expect(seconds).toBeGreaterThan(0);
    expect(seconds).toBeLessThanOrEqual(300);
  });
});

describe("the refresh's own GET (not fetch)", () => {
  let server: Server;
  let base: string;
  let seen: { auth?: string; url?: string } = {};
  beforeEach(async () => {
    server = createServer((req, res) => {
      seen = { auth: req.headers.authorization, url: req.url };
      if (req.url === "/ok") { res.setHeader("content-type", "application/json"); res.end(JSON.stringify({ status: 200, collection: { id: 1 } })); }
      else if (req.url === "/denied") { res.statusCode = 403; res.end("no"); }
      else res.end("<html>not json</html>");
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterEach(async () => { vi.unstubAllGlobals(); await new Promise<void>((resolve) => server.close(() => resolve())); });

  test("does NOT use fetch: Next makes a no-store fetch inside an ISR render throw (\"Page changed from static to dynamic\"), which killed the refresh in production", async () => {
    vi.stubGlobal("fetch", () => { throw new Error("Page changed from static to dynamic at runtime"); });
    await expect(httpGetJson(`${base}/ok`, "segredo-de-teste")).resolves.toEqual({ status: 200, collection: { id: 1 } });
    expect(seen.auth).toBe("Bearer segredo-de-teste");
  });

  test("a non-2xx answer or a body that is not JSON is an error, and the token is never in the message", async () => {
    const denied = await httpGetJson(`${base}/denied`, "segredo-de-teste").catch((e: Error) => e.message);
    expect(denied).toBe("INK responded 403");
    const html = await httpGetJson(`${base}/qualquer`, "segredo-de-teste").catch((e: Error) => e.message);
    expect(html).toBe("INK answer is not JSON");
    expect(`${denied} ${html}`).not.toContain("segredo-de-teste");
  });

  test("a refresh that cannot run says so in the logs instead of dying silently", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const dir = mkdtempSync(path.join(tmpdir(), "log-"));
    try {
      const { d } = deps(() => { throw new Error("INK responded 403"); });
      refreshInBackground([], { dir, deps: { ...d, category: "personalizaveis" }, nowMs: Date.parse("2026-12-09T12:00:00.000Z") });
      await vi.waitFor(() => expect(warn).toHaveBeenCalled());
      expect(String(warn.mock.calls[0]?.[0])).toContain("personalizaveis.refresh-error");
      expect(String(warn.mock.calls[0]?.[0])).toContain("INK responded 403");
    } finally {
      warn.mockRestore();
      rmSync(dir, { recursive: true, force: true });
      resetPersonalizablesForTests();
    }
  });
});

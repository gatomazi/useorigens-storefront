import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { personalizationCards } from "@/lib/customization/hub";
import {
  CREATED_SINCE, PERSONALIZABLES_FILE, INK_IMAGE_URL, inkCardLookup, TTL_MS, inkPriceLookup, inkSlugOf, personalizableOf, readPersonalizables, refreshInBackground, refreshPersonalizables,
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
    const cards = personalizationCards(d, media, "sul", new Date(), inkCardLookup([d], { dir }));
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
    const cards = personalizationCards(d, media, "sul", new Date(), inkCardLookup([d], { dir }));
    expect(cards.map((c) => c.id)).toEqual(["lendas"]); // "ceia": INK has not answered yet; "plain": no picture anywhere
    expect(cards[0]).toMatchObject({ href: URL_UNI, title: "Lendas", price: "R$ 99,90", fullPrice: "R$ 124,90", image: { src: IMG, width: 800, height: 820, alt: "Lendas" } });
    expect(personalizationCards(d, media, "sul")).toEqual([]); // no INK lookup at all (the search index, a test): nothing to show
    // a model with a picture of its own keeps it
    const own = doc([model({ id: "own", inkUrl: URL_UNI })]);
    expect(personalizationCards(own, media, "sul", new Date(), inkCardLookup([own], { dir }))[0].image.src).toBe("/m/x.webp");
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
    expect(inkPriceLookup([doc([model({ active: false, inkUrl: URL_UNI }), model({ id: "b" })])], { dir })(URL_UNI)).toBeNull();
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
    const lookup = inkPriceLookup([sul, norte], { dir });
    expect(lookup(URL_UNI)).toEqual({ price: "124.90", promotionalPrice: "99.90" });
    expect(lookup(URL_CEIA)).toEqual({ price: "124.90", promotionalPrice: null });
    expect(lookup("https://loja.useorigens.com.br/useorigens/product/desconhecido")).toBeNull();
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

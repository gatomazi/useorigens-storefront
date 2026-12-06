import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, test, vi } from "vitest";
import { designLink, designPageEnabled } from "@/lib/catalog/design-page";
import { cityBySlug } from "@/lib/geo/cities";

/**
 * The design's own page (`/<região>/<uf>/<cidade>/<família>`) is closed by default: choosing a design ends on INK. `DESIGN_PAGE=on` brings it back
 * (INK headless checkout, someday). These tests pin both modes and what the switch takes with it (hero links, sitemap); the redirect itself is in tests/e2e-design-page.
 */
const INK = "https://www.usesul.com.br/usesul/product/pinhao-origem-pr-3890265";
const binding = { storeProductUrl: INK, inkProductId: "3890265", price: 99.9 };
const place = { pagePath: "/sul/pr/pinhao/ponto-de-origem", familyId: "ponto-de-origem", familyName: "Ponto de Origem", cityName: "Pinhão", uf: "PR" };

describe("the switch", () => {
  test("given no variable, when read, then the page is closed; only 'on' (any case, spaces ignored) opens it", () => {
    expect(designPageEnabled({})).toBe(false);
    expect(designPageEnabled({ DESIGN_PAGE: "" })).toBe(false);
    for (const value of ["off", "true", "1", "yes", "onn"]) expect(designPageEnabled({ DESIGN_PAGE: value })).toBe(false);
    for (const value of ["on", "ON", "  On "]) expect(designPageEnabled({ DESIGN_PAGE: value })).toBe(true);
  });
});

describe("a link from a hero card", () => {
  test("given the page closed and a verified INK URL, when the link is built, then it is the INK product with its GoToInk params", () => {
    const link = designLink(binding, place, {});
    expect(link.href).toBe(INK);
    expect(link.track).toEqual({ productId: "3890265", sourceSection: "hero_product", city: "Pinhão", state: "PR", family: "ponto-de-origem", value: 99.9, productName: "Ponto de Origem", destinationUrl: INK });
  });

  test("given the page open, when the link is built, then it is the storefront page and nothing is tracked", () => {
    expect(designLink(binding, place, { DESIGN_PAGE: "on" })).toEqual({ href: place.pagePath });
  });

  test("given a product whose INK URL cannot be verified (foreign host, plain http, simulated preview item), when the link is built, then it falls back to the page, never to a broken link", () => {
    for (const unverified of [{ ...binding, storeProductUrl: "https://evil.example/x" }, { ...binding, storeProductUrl: INK.replace("https", "http") }, { ...binding, simulated: true as const }]) {
      expect(designLink(unverified, place, {})).toEqual({ href: place.pagePath });
    }
  });

  test("given a piece with no place (no city, no state), when the link is built, then the event carries no empty place", () => {
    const { track } = designLink(binding, { ...place, cityName: "", uf: "" }, {});
    expect(track?.city).toBeUndefined();
    expect(track?.state).toBeUndefined();
  });
});

describe("the sitemap", () => {
  let dir: string;
  let sitemap: typeof import("@/app/sitemap").default;
  const NOW = "2026-12-06T00:00:00.000Z";

  beforeAll(async () => {
    dir = await mkdtemp(path.join(tmpdir(), "uo-design-page-"));
    const city = cityBySlug("SC", "florianopolis")!;
    const bindings = [
      { cityId: city.id, designFamily: "ponto-de-origem", designVariant: "base", commerceStoreKey: "use-sul", inkProductId: "1", slug: "p-1", storeProductUrl: "https://www.usesul.com.br/usesul/product/p-1", imageUrl: "https://img.example/1.jpg", price: 109.9, syncedAt: NOW },
    ];
    const snapshot = { version: 1, stores: { "use-sul": { commerceStoreKey: "use-sul", syncedAt: NOW, productCount: bindings.length, bindings, merch: [], excluded: [] } } };
    await writeFile(path.join(dir, "catalog-snapshot.json"), JSON.stringify(snapshot));
    vi.stubEnv("CATALOG_SNAPSHOT_DIR", dir);
    vi.resetModules();
    sitemap = (await import("@/app/sitemap")).default;
  });
  afterAll(async () => {
    vi.unstubAllEnvs();
    await rm(dir, { recursive: true, force: true });
  });

  const paths = () => sitemap().map((e) => new URL(e.url).pathname);

  test("given the page closed, when the sitemap is built, then the city is listed and its design page, which only redirects, is not", () => {
    const listed = paths();
    expect(listed).toContain("/sul/sc/florianopolis");
    expect(listed).not.toContain("/sul/sc/florianopolis/ponto-de-origem");
  });

  test("given the page open (DESIGN_PAGE=on), when the sitemap is built, then the design page is listed again", () => {
    vi.stubEnv("DESIGN_PAGE", "on");
    try {
      expect(paths()).toContain("/sul/sc/florianopolis/ponto-de-origem");
    } finally {
      vi.stubEnv("DESIGN_PAGE", "");
    }
  });
});
